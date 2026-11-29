# Integrating upstream

`origin` is lewisthornton/fm-scoutreporter, the only publication target. `upstream` is SebastianFoder/fm-scoutreporter, used for reading. The SR0 comparison point is 8f96178ca6a3d965552e9b39ee358d817263ed98 (1.29.2). No newer upstream revision was integrated for SR0.

For an approved sync, use a clean integration branch from fork master. Inspect remote URLs and changes before merging:

```sh
git remote -v
git fetch upstream master
git log --oneline 8f96178..upstream/master
git diff --stat 8f96178 upstream/master
git diff 8f96178 upstream/master -- apps/desktop .github/workflows reader packages/core
```

Review the changelog, licence changes, importer schemas and reader offsets. Merge the reviewed upstream SHA into the integration branch. Resolve individual conflicts against the upstream behaviour and the fork regression tests. In particular check the desktop package name, NSIS uninstaller paths, appId, shortcut, user/session storage, update IPC, web download route and every release trigger. Record the previous/new upstream SHAs, conflict decisions and exact tests in the PR.

Run the development verification commands and Windows installer/smoke checks again. After an FM patch follow reader/REPIN.md and validate the supported game build with disposable data before claiming compatibility. Submit the sync for review and explicit merge approval. Update the comparison point only after acceptance.
