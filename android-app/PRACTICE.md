# 雅思背词 1.1.0

安装 dist/IELTS-Practice.apk，支持 Android 7.0 及以上，建议使用较新的 Android System WebView。包名 com.ielts.vocabulary.practice，可与原版共存。此包为本机个人学习签名，教材资源使用范围见仓库 COPYRIGHT.md。

首页默认每天 20 个新词。选定章节只影响新词，跨章到期词优先。选“只复习”可暂停新词。切换看词回忆、看义拼写、听写后，点绿色按钮开始。先回想，再翻卡并按记忆程度评分。只有评分后才保存该次训练。FSRS 根据每次评分安排复习，“忘记”的新词约一分钟后重新出现。主页的学习记录按本地日期统计。

查词页或卡片上的收藏都进入生词本。生词本自测不计入每日任务。导出文件可在 Anki 里按制表符分隔的 UTF-8 文本导入，第一列为单词，第二列为释义与例句。部分文件管理器会追加 .txt。词表不包含学习进度。进度保存在应用内，清除数据或卸载会丢失。

## 本地构建

在 android-app 下执行 bash build-local.sh，然后执行 python3 tests/check-apk.py。需要 Python 3、JDK、Android SDK 34 和 Build Tools 34.0.0。默认使用 macOS Android Studio 自带的 JDK。可设置 JAVA_HOME 和 ANDROID_HOME。保留 dist/practice.keystore 以便后续覆盖安装。该密钥采用调试用途的默认密码，请勿上传或用于正式发行。

离线调度库由 ts-fsrs 6.0.1 和 esbuild 0.28.2 打包，见 assets/FSRS-LICENSE.txt。在临时目录重建时使用以下命令，将生成的 fsrs.js 放入 app/src/main/assets。

```sh
npm install --ignore-scripts ts-fsrs@6.0.1 esbuild@0.28.2
echo 'import {fsrs,createEmptyCard} from "ts-fsrs"; window.scheduler=fsrs(); window.newCard=createEmptyCard;' > entry.js
node_modules/.bin/esbuild entry.js --bundle --target=chrome80 --minify --outfile=fsrs.js
```
