# @enbox/contexts

## 0.1.3

### Patch Changes

- [#10](https://github.com/enboxorg/enbox-contexts/pull/10) [`ea1d03c`](https://github.com/enboxorg/enbox-contexts/commit/ea1d03c1bf33a8562e381d60d7a5baf5e2b06c66) Thanks [@LiranCohen](https://github.com/LiranCohen)! - Update README usage examples (`#9`) and verify compatibility against `@enbox/api@0.6.108`.

## 0.1.2

### Patch Changes

- [#7](https://github.com/enboxorg/enbox-contexts/pull/7) [`3fb0021`](https://github.com/enboxorg/enbox-contexts/commit/3fb00212286fbe2b09baca36393b6e6bc241a00a) Thanks [@LiranCohen](https://github.com/LiranCohen)! - Add `$publishable` and `$publicAudience` (including `readonly string[]` in `ModuleRuleSetValue`) to structural `ModuleRuleSet` host types for `@enbox/dwn-sdk-js@0.5.2` / `@enbox/api@0.6.104` compatibility.

## 0.1.1

### Patch Changes

- [#1](https://github.com/enboxorg/enbox-contexts/pull/1) [`8b51110`](https://github.com/enboxorg/enbox-contexts/commit/8b51110ebc61316acf10a7ddd784b032b0a37fb7) Thanks [@LiranCohen](https://github.com/LiranCohen)! - Support composed consumer modules attached at descendant `$ref` paths beneath a shared context root (`ModuleContextAttachmentPath`) and derive canonical module role-scope descriptors directly from `enbox.using(module).graph` without requiring a host `enbox.modules` facade.
