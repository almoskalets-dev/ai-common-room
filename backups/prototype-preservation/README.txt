Common Room — резервная копия index.html
========================================

Источник: almoskalets-dev/ai-common-room, ветка main, путь /index.html
HEAD коммит: 52fd8d7888a3262a167e5660b4c48c7ed22ed47f
Git blob SHA-1 исходника: f10746e09c0a12e9f8ff3a44976b613d53960627
SHA-256 исходника: 6b2970bda5dae332a95e92fd793ca3e8c4ab7c47e19fd1401ab2a1140db43d3f
Дата создания (Europe/Kyiv): 2026-12-11 00:36:36 EET

Архив: backups/prototype-preservation/index.html.zip.enc
Содержимое: только index.html

Шифрование: AES-256-CBC, OpenSSL, PBKDF2, 600000 итераций, случайная соль.
Пароль хранится в GitHub Actions Secret BACKUP_PASSWORD и в репозитории отсутствует.

Расшифровка:
  openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -in index.html.zip.enc -out index.html.zip -pass pass:'ВАШ_ПАРОЛЬ'
  unzip index.html.zip

Проверка после восстановления:
  sha256sum index.html        # ожидается 6b2970bda5dae332a95e92fd793ca3e8c4ab7c47e19fd1401ab2a1140db43d3f
  git hash-object index.html  # ожидается f10746e09c0a12e9f8ff3a44976b613d53960627
