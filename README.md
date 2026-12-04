# SixTONES VIDEO ARCHIVE

SixTONESの動画所持情報を管理・公開するための小さなWebアプリです。

## できること
- 誰でも閲覧できる公開リスト
- 管理者メールアドレスでログインして動画・カテゴリを編集
- カテゴリは親子関係で何階層でも作成可能
- 動画項目：タイトル、投稿日、備考、画質
- タイトル・備考・カテゴリ名で検索
- iPhone / PC対応

## 重要：公開前に必要な設定
このプロジェクトは画面とアプリのコード一式です。公開URLやログインを有効にするには、あなた自身のGitHubとSupabaseの設定が必要です。こちらからあなたのアカウントにログインしたり、代わりに公開したりはできません。

### 1. Supabaseプロジェクトを作成
1. https://supabase.com/ でアカウントを作り、New projectを選択
2. Project URL と anon / publishable key を控える
3. Authentication > Providers > Email で Emailログインを有効にする
4. Authentication > Users から管理者ユーザーを作成する（あなたのメールアドレスとパスワード）

### 2. データベースを作成
1. SupabaseのSQL Editorを開く
2. `supabase-schema.sql` の内容を貼り付ける
3. `REPLACE_WITH_YOUR_EMAIL` を管理者メールアドレスに置換
4. Runを押す

このSQLは公開閲覧を許可し、編集・追加・削除を指定メールアドレスのログインユーザーに限定します。管理者メールアドレスは `config.js` にも同じものを設定してください。

### 3. config.jsを作る
`config.example.js` を複製してファイル名を `config.js` に変更し、次の値を設定します。

- `SUPABASE_URL`: SupabaseのProject URL
- `SUPABASE_ANON_KEY`: Supabaseのanon / publishable key
- `ADMIN_EMAIL`: 管理者として登録したメールアドレス

**service_role key / secret key は絶対にブラウザ側のファイルに入れないでください。** anon / publishable keyを使い、データベース側のRLSで保護します。

### 4. GitHub Pagesで公開
1. GitHubで新しいPublic repositoryを作成（例：`sixtones-video-archive`）
2. このフォルダ内のファイルをすべてリポジトリ直下にアップロード
3. `config.js` もアップロード（このファイルには公開用anon keyしか入れない）
4. Settings > Pages > Build and deployment で Deploy from a branch を選択
5. Branchを `main`、folderを `/ (root)` にしてSave
6. 数分後に表示される `https://ユーザー名.github.io/リポジトリ名/` が公開URL

### 5. 使い方
- 公開ページ：トップでカテゴリを選択して動画を閲覧
- 管理ページ：ヘッダーの「管理者ログイン」からログイン
- 管理画面でカテゴリ・サブカテゴリを作成
- 動画を登録すると公開ページに反映
- カテゴリは動画や子カテゴリが残っていると削除できません。先に動画や下位カテゴリを移動・削除してください。

## セキュリティ上の注意
- GitHub Pagesのサイト自体は公開です。公開した所持情報はURLを知る人以外にも検索等で見つかる可能性があります。
- 公開ページに動画ファイル、会員限定URL、個人情報、パスワードを掲載しないでください。
- 管理権限はSupabaseのRow Level Securityで制限しています。フロント側のログイン画面だけで保護しているわけではありません。
- GitHubリポジトリをPublicにする場合、config.jsにservice_role keyを絶対に含めないでください。
- SupabaseのAuthenticationで公開登録を無効化し、管理者ユーザーだけを作成してください。

## 補足
Google Fontsを読み込むため、初回表示時にインターネット接続が必要です。フォントが読み込めない場合も標準フォントで表示されます。
