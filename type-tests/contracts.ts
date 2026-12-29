import type { Enbox } from '@enbox/api';
import { defineModule, recordCodecs } from '@enbox/api';
import type { ModuleRuleSet } from '../src/host-types.js';
import type {
  ContextRecordsApi,
  ContextRolePath,
  ContextRolesAtPath,
  ContextRootPath,
  EnboxHost,
  ModuleAttachmentPaths,
  ModuleContextAttachmentPath,
  ModuleDefinition,
  ModulePaths,
  RecordCodec,
  TypedModule,
} from '../src/index.js';
import { bindContexts, defineContextModule } from '../src/index.js';

type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false;
type Expect<T extends true> = T;

function jsonCodec<T>(): RecordCodec<T> {
  return {
    encode: value => ({
      data: new Blob([JSON.stringify(value)], { type: 'application/json' }),
      dataFormat: 'application/json',
    }),
    decode: async data => (await data.json()) as T,
  };
}

function makeModule<const D extends ModuleDefinition, C extends Record<string, RecordCodec<unknown>>, Deps extends Record<string, TypedModule> = Record<string, never>>(
  definition: D,
  codecs: C,
  dependencies?: Deps,
): TypedModule<D, C, Deps> {
  return {
    definition,
    codecs,
    dependencies: (dependencies ?? {}) as Deps,
  };
}

const EncryptedNotebook = makeModule(
  {
    module: 'https://example.com/modules/notebooks/v1',
    published: true,
    types: {
      notebook: { dataFormats: ['application/json'] },
      page: { dataFormats: ['application/json'], encryptionRequired: true },
      title: { dataFormats: ['application/json'], encryptionRequired: true },
      change: { dataFormats: ['application/json'], encryptionRequired: true },
      member: { dataFormats: ['application/json'] },
      viewer: { dataFormats: ['application/json'] },
    },
    structure: {
      notebook: {
        page: {
          $actions: [
            { role: 'notebook/page/member', can: ['read'] },
            { role: 'notebook/page/viewer', can: ['read'] },
          ],
          title: {
            $recordLimit: { max: 1 },
            $actions: [{ role: 'notebook/page/member', can: ['read', 'co-update'] }],
          },
          change: {
            $squash: true,
            $actions: [{ role: 'notebook/page/member', can: ['create', 'read'] }],
          },
          member: { $role: true },
          viewer: { $role: true },
        },
      },
    },
  },
  {
    notebook: jsonCodec<{ name: string }>(),
    page: jsonCodec<{ summary: string }>(),
    title: jsonCodec<{ title: string }>(),
    change: jsonCodec<{ delta: string }>(),
    member: jsonCodec<{ label: string }>(),
    viewer: jsonCodec<{ label: string }>(),
  },
);

const _PlaintextEvents = makeModule(
  {
    module: 'https://example.com/modules/events/v1',
    published: true,
    types: {
      event: { dataFormats: ['application/json'] },
      organizer: { dataFormats: ['application/json'] },
    },
    structure: {
      event: {
        $actions: [{ role: 'event/organizer', can: ['read'] }],
        organizer: { $role: true },
      },
    },
  },
  {
    event: jsonCodec<{ title: string }>(),
    organizer: jsonCodec<{ handle: string }>(),
  },
);

const RealtimeExtension = makeModule(
  {
    module: 'https://example.com/modules/notebooks/realtime/v1',
    published: true,
    uses: { core: 'https://example.com/modules/notebooks/v1' },
    types: {
      live: { dataFormats: ['application/json'], encryptionRequired: true },
    },
    structure: {
      page: {
        $ref: 'core:notebook/page',
        live: {
          $recordLimit: { max: 1 },
          $actions: [{ role: 'core:notebook/page/member', can: ['read', 'co-update'] }],
        },
      },
    },
  },
  {
    live: jsonCodec<{ relay: string }>(),
  },
  { core: EncryptedNotebook },
);

export type _EncryptedRoots = Expect<Equal<ContextRootPath<typeof EncryptedNotebook.definition>, 'notebook/page'>>;
export type _EncryptedRoles = Expect<
  Equal<ContextRolesAtPath<typeof EncryptedNotebook.definition, 'notebook/page'>, 'notebook/page/member' | 'notebook/page/viewer'>
>;
export type _PlaintextRoots = Expect<Equal<ContextRootPath<typeof _PlaintextEvents.definition>, 'event'>>;
export type _PlaintextRolePath = Expect<Equal<ContextRolePath<typeof _PlaintextEvents.definition>, 'event/organizer'>>;
export type _AttachmentPath = Expect<
  Equal<ModuleAttachmentPaths<typeof RealtimeExtension, 'https://example.com/modules/notebooks/v1', 'notebook/page'>, 'page'>
>;
export type _UnattachedIsNever = Expect<
  Equal<ModuleAttachmentPaths<typeof RealtimeExtension, 'https://example.com/modules/notebooks/v1', 'notebook'>, never>
>;
export type _DescendantContextAttachment = Expect<
  Equal<ModuleContextAttachmentPath<typeof RealtimeExtension, 'https://example.com/modules/notebooks/v1', 'notebook'>, 'page'>
>;

// Fix #9: Widened Root = string preserves concrete descendant paths rather than collapsing to `never`.
declare const widenedRecords: ContextRecordsApi<
  typeof EncryptedNotebook.definition,
  typeof EncryptedNotebook.codecs,
  string
>;
void widenedRecords.create('notebook/page/change', { data: { delta: 'ok' }, squash: true });
void widenedRecords.set('notebook/page/title', { data: { title: 'Hello' } });
// @ts-expect-error role paths are excluded from ContextRecordsApi
void widenedRecords.create('notebook/page/member', { data: { label: 'Alice' } });

export async function verifyBindContextsSurface(enbox: EnboxHost): Promise<void> {
  const companion = defineContextModule(EncryptedNotebook);
  const contexts = bindContexts(enbox, companion).withModules({ realtime: RealtimeExtension });

  const owned = await contexts.open('notebook/page', 'nb1/pg1');
  await owned.members.set('did:dht:alice', { role: 'notebook/page/member', data: { label: 'Alice' } });
  await owned.invite('did:dht:alice', { preview: { title: 'Roadmap' } });
  // @ts-expect-error cannot create another root inside a bound context
  await owned.records.create('notebook/page', { data: { summary: 'dup' } });
  await owned.records.set('notebook/page/title', { data: { title: 'Roadmap' } });

  const shared = await contexts.follow('notebook/page', { ownerDid: 'did:dht:owner', id: 'nb1/pg1' });
  const role: 'notebook/page/member' | 'notebook/page/viewer' = shared.role;
  void role;
  const realtime = shared.using(RealtimeExtension);
  const pathCheck: 'page' = realtime.path;
  void pathCheck;
  await realtime.records.set('page/live', { data: { relay: 'wss://nostr-1.fly.dev' } });

  const inbox = await contexts.invitations.list();
  if (inbox[0] !== undefined) {
    const accepted = await inbox[0].accept();
    await accepted.refresh();
  }
}

const RealApiWorkspace = defineModule({
  definition: {
    module: 'https://example.com/modules/api-interop/workspace/v1',
    published: true,
    types: {
      workspace: { dataFormats: ['application/json'] },
      doc: { dataFormats: ['application/json'], encryptionRequired: true },
      member: { dataFormats: ['application/json'] },
    },
    structure: {
      workspace: {
        $actions: [{ role: 'workspace/member', can: ['read'] }],
        doc: {
          $actions: [{ role: 'workspace/member', can: ['create', 'read', 'co-update'] }],
        },
        member: { $role: true },
      },
    },
  },
  codecs: {
    workspace: recordCodecs.json<{ name: string }>(),
    doc: recordCodecs.json<{ body: string }>(),
    member: recordCodecs.json<{ handle: string }>(),
  },
});

const RealApiComments = defineModule({
  definition: {
    module: 'https://example.com/modules/api-interop/comments/v1',
    published: true,
    uses: { ws: 'https://example.com/modules/api-interop/workspace/v1' },
    types: {
      comment: { dataFormats: ['application/json'], encryptionRequired: true },
    },
    structure: {
      doc: {
        $ref: 'ws:workspace/doc',
        comment: {
          $actions: [{ role: 'ws:workspace/member', can: ['create', 'read'] }],
        },
      },
    },
  },
  codecs: {
    comment: recordCodecs.json<{ text: string }>(),
  },
  dependencies: { ws: RealApiWorkspace },
});

const RealApiPublishable = defineModule({
  definition: {
    module: 'https://example.com/modules/api-interop/publishable/v1',
    published: true,
    types: {
      doc: { dataFormats: ['application/json'], encryptionRequired: true },
      section: { dataFormats: ['application/json'], encryptionRequired: true },
      member: { dataFormats: ['application/json'] },
    },
    structure: {
      doc: {
        $publishable: true,
        $publicAudience: ['section'],
        $actions: [{ role: 'doc/member', can: ['read'] }],
        section: {
          $actions: [{ role: 'doc/member', can: ['create', 'read'] }],
        },
        member: { $role: true },
      },
    },
  },
  codecs: {
    doc: recordCodecs.json<{ title: string }>(),
    section: recordCodecs.json<{ body: string }>(),
    member: recordCodecs.json<{ handle: string }>(),
  },
});

const _publishableDefinition: ModuleDefinition = RealApiPublishable.definition;
const _publishableRuleSet: ModuleRuleSet = RealApiPublishable.definition.structure.doc;
const _invalidPublishableRuleSet: ModuleRuleSet = {
  // @ts-expect-error $publishable only permits `true`
  $publishable: false,
};
void [_publishableDefinition, _publishableRuleSet, _invalidPublishableRuleSet];

export type _PublishableRuleSetProps = [
  Expect<Equal<ModuleRuleSet['$publishable'], true | undefined>>,
  Expect<Equal<ModuleRuleSet['$publicAudience'], readonly string[] | undefined>>,
];
export type _PublishablePaths = Expect<
  Equal<ModulePaths<typeof RealApiPublishable.definition>, 'doc' | 'doc/section' | 'doc/member'>
>;
export type _PublishableRoots = Expect<Equal<ContextRootPath<typeof RealApiPublishable.definition>, 'doc'>>;
export type _PublishableRoles = Expect<Equal<ContextRolesAtPath<typeof RealApiPublishable.definition, 'doc'>, 'doc/member'>>;

export async function verifyPublishedEnboxApiInterop(enbox: Enbox): Promise<void> {
  const hostCheck: EnboxHost = enbox;
  void hostCheck;

  const companion = defineContextModule(RealApiWorkspace);
  const contexts = bindContexts(enbox, companion).withModules({ comments: RealApiComments });
  const shared = await contexts.follow('workspace', { ownerDid: 'did:dht:owner', id: 'ws1' });
  const comments = shared.using(RealApiComments);
  const pathCheck: 'doc' = comments.path;
  void pathCheck;
  await comments.records.create('doc/comment', { parentContextId: 'ws1/doc1', data: { text: 'LGTM' } });

  const publishableContexts = bindContexts(enbox, defineContextModule(RealApiPublishable));
  const publishable = await publishableContexts.open('doc', 'doc1');
  await publishable.records.create('doc/section', { data: { body: 'Public summary' } });
}
