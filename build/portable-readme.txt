{{PRODUCT}} {{VERSION}} - mode Poste (version portable)
==============================================

Lancer
------
1. Décompresser le ZIP dans un dossier à soi (par exemple Documents\{{PRODUCT}}). Garder les fichiers ensemble :
   {{PRODUCT}}.exe a besoin de wwwroot, e_sqlite3.dll et Microsoft.Data.SqlClient.SNI.dll à côté de lui.
2. Double-cliquer sur {{PRODUCT}}.exe. Le navigateur s'ouvre sur l'application, qui tourne sans fenêtre : son icône
   est près de l'horloge (parfois sous la flèche ^). Un clic sur l'icône : « Ouvrir {{PRODUCT}} », « Quitter {{PRODUCT}} ».
3. Pour quitter : le menu du compte, en haut à droite, puis « Quitter {{PRODUCT}} » (ou le menu de l'icône).

Un second lancement ouvre simplement le navigateur sur l'application déjà lancée.

Données
-------
Le fichier de données, ses sauvegardes et le journal sont dans %LOCALAPPDATA%\{{PRODUCT}} (rien n'est écrit ailleurs).
Réglages facultatifs (port, emplacement des données, langue) : %LOCALAPPDATA%\{{PRODUCT}}\settings.json.

Internet et liens vers le site
------------------------------
Rien ne part vers Internet sans un geste de la personne. L'assistant IA est éteint à l'installation : une fois un
fournisseur distant réglé dans « Paramètres de l'IA », l'application appelle ce seul fournisseur, quand on sollicite
l'assistant. Les voix en ligne de la présentation ne servent que si on les autorise. Sur un clic seulement,
l'application ouvre dans le navigateur la page des versions du site (« Rechercher une mise à jour ») et la galerie
de modèles. Pour masquer ces liens et le rappel de l'accueil,
écrire { "SiteLinks": false } dans settings.json (ou ajouter cette propriété au fichier), puis relancer {{PRODUCT}}.
Ce fichier reste modifiable par la personne du poste : c'est un réglage de confort, pas une règle imposée.

Vérifier la copie
-----------------
L'empreinte SHA-256 du ZIP est publiée à côté de lui (fichier .sha256). Sous PowerShell :
  Get-FileHash -Algorithm SHA256 .\{{PRODUCT}}-*-portable.zip
Le fichier n'est pas signé : Windows peut afficher un avertissement SmartScreen au premier lancement.

Licences et composants
----------------------
Usage libre et gratuit, y compris en entreprise. Le dossier licenses contient la licence du produit (Apache-2.0),
celle du coeur, et celles des composants tiers ; sbom.cdx.json décrit les composants livrés (CycloneDX 1.5).
Utiliser {{PRODUCT}} vaut acceptation de ces licences, dont les conditions de Microsoft pour les composants Windows.

------------------------------------------------------------------------------------------------------------------

{{PRODUCT}} {{VERSION}} - desktop mode (portable)

Unzip into a folder of your own and keep the files together; double-click {{PRODUCT}}.exe: the browser opens on the
application, which runs without a window; its icon is near the clock (click it: "Open {{PRODUCT}}", "Quit {{PRODUCT}}").
To quit: the account menu (top right), then "Quit {{PRODUCT}}", or the menu of the icon. A second start opens the
browser on the application already running. Data, backups and log: %LOCALAPPDATA%\{{PRODUCT}}. Nothing goes to the
Internet without a gesture of the person: the AI assistant is off at installation; once a remote provider is set in
"AI settings", the application calls that provider only, when the assistant is asked; the online voices of the
presentation are used only once allowed. On a click only, it opens the versions page and the template gallery of
the site in the browser: "SiteLinks": false in %LOCALAPPDATA%\{{PRODUCT}}\settings.json hides these links (restart
{{PRODUCT}}; the person can still change the file). Free to use, including in a company. Licences: licenses folder;
using {{PRODUCT}} means accepting them, including the Microsoft terms of the Windows components. Components:
sbom.cdx.json.
Check the copy against the SHA-256 published beside the ZIP (.sha256 file), in PowerShell:
  Get-FileHash -Algorithm SHA256 .\{{PRODUCT}}-*-portable.zip
The file is not signed: Windows may show a SmartScreen warning on the first launch.

------------------------------------------------------------------------------------------------------------------

{{PRODUCT}} {{VERSION}} - PC モード（ポータブル版）

ZIP ファイルを自分用のフォルダーに展開し、展開したファイルはすべて同じフォルダーにまとめておきます。
{{PRODUCT}}.exe をダブルクリックすると、ブラウザーでアプリケーションが開きます。
アプリケーションはウィンドウなしで動作します。アイコンは時計の近くにあり、
クリックすると [{{PRODUCT}} を開く] と [{{PRODUCT}} を終了] が表示されます。
終了するには、右上のアカウントメニューで [{{PRODUCT}} を終了] を選ぶか、アイコンのメニューを使います。
もう一度起動しても、動作中のアプリケーションをブラウザーで開くだけです。
データ、バックアップ、ログは %LOCALAPPDATA%\{{PRODUCT}} にあります。
利用者が操作しない限り、インターネットには何も送信されません。AI アシスタントは既定ではオフです。
[AI の設定] で外部のプロバイダーを設定すると、アシスタントに依頼したときに限り、
アプリケーションはそのプロバイダーだけを呼び出します。発表のオンライン音声は、許可した場合にだけ使われます。
クリックしたときに限り、Web サイトのバージョンページとテンプレートギャラリーがブラウザーで開きます。
%LOCALAPPDATA%\{{PRODUCT}}\settings.json に「"SiteLinks": false」と書き込むと、これらのリンクは表示されなくなります
（{{PRODUCT}} を再起動してください。このファイルは利用者がいつでも変更できます）。
企業での利用を含め、無料で自由に使用できます。ライセンスは licenses フォルダーにあります。
{{PRODUCT}} を使用すると、Windows コンポーネントに関する Microsoft の使用条件を含め、
これらのライセンスに同意したものとみなされます。同梱のコンポーネントは sbom.cdx.json に記載されています。
コピーを確認するには、ZIP と一緒に公開されている SHA-256 フィンガープリント（.sha256 ファイル）と照合します。
PowerShell では次のコマンドを使います。
  Get-FileHash -Algorithm SHA256 .\{{PRODUCT}}-*-portable.zip
このファイルには署名がないため、初回起動時に Windows の SmartScreen の警告が表示される場合があります。
