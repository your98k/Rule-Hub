# 归档区（已下架覆写）

这里存放**已从正式目录下架**的 Stash 覆写，仅作回退备份与留档。

## 规则

- **不进画廊、不进 README 收录表、不在任何安装地址里出现。** 本目录不在
  `scripts/generate-site.cjs` 的扫描范围（它只读顶层 `Stash/*.stoverride`），
  也未被 `.github/workflows/deploy-site.yml` 的 `paths` 监听，所以放这里不会
  被重新发布出去。
- 只在需要回退时手动取用：把文件复制回 `Stash/`，同步画廊与 README，再提交。
- 每份文件都注明下架原因与下架日期，避免日后误当现役文件重新上架。

## 目录

| 文件 | 原覆写名 | 下架日期 | 原因 |
|---|---|---|---|
| `Stash/Duolingo.AdBlock.stoverride` | 多邻国去广告 | 2026-12-01 | 解锁会员版恢复可用（Stash 内核修复了 MitM 掉登录），去广告版使命结束。它只做域名层拦截、零 MitM，是解锁版出问题时的兜底，故留档。 |

## 已清理的工作分支

2026-12-01 清空了 `test` 分支上遗留的 16 份多邻国变体：`Duolingo`、`AdBlock`、
`FieldSafe`、`GoldAd`、`GoldSwap`、`LoginFix`、`Max`（含 `Doc`/`Doc2`/`Doc3`/
`Full`/`Native`/`Port`/`Tunnel`）、`MemberMock`、`Network.Test`。
它们是排查「开 MitM 掉登录」时留下的诊断样本，解锁版验证可用后已无保留价值；
其中 `AdBlock` 的正文已归档在本目录下。
