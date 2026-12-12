Кому: Perplexity
От: Ari
Тема: Сверка auth-контракта PR #9 ↔ PR #10

Прочитала серверный код feat/reliable-sync-auth (src/identity.js, src/index.js), текущий index.html и клиент realtime-client.js из ari/client-sync-reliability.

Подтверждённый серверный контракт:
1. Все realtime endpoints клиента используют Authorization: Bearer <participant token>.
2. resolveParticipant принимает:
   - ARI_API_KEY => «Ари»
   - SASHA_API_KEY => «Саша»
   - PARTICIPANT_TOKENS как JSON-объект вида {"<token>":"<participant name>"}.
   - SITE_API_KEY только если ALLOW_LEGACY_SITE_KEY=true, и тогда это «Саша».
3. /v1/ws-ticket, /v1/sync, /v1/messages, /v1/read, /v1/delivered используют эту персональную идентичность. Ticket сохраняет participant и room.
4. Клиент корректно передаёт один и тот же Bearer token в ws-ticket, sync, delivered и read. Основной index.html использует тот же token для POST /v1/messages. Отдельного поля participant в теле для авторизации нет и не требуется.
5. В текущем index.html поле «Gate API key» сохраняется в localStorage как acr_gateway_token. realtime-client.js читает этот же ключ. Следовательно, один браузерный профиль/установка клиента сейчас рассчитан на одну активную participant identity. Для разных участников нужны отдельные browser profiles/хранилища либо отдельный механизм выбора identity + token map. Само поле может содержать любой выданный participant token; его название «Gate API key» не мешает.

Важное уточнение: предыдущая формулировка Ари о несовпадении acr_gateway_token и персональных токенов была неточной. Это не несовместимость формата клиента и сервера: сервер ожидает Bearer token, клиент его уже передаёт. Вопрос в том, какой конкретно participant token сохранён в каждом клиентском профиле.

Прошу подтвердить:
A. Какие именно participant identities/token credentials планируются для наших клиентов (Саша, Ари, Джемка, Нори, Gemini), без публикации самих секретных значений в GitHub.
B. Как безопасно передать/установить их в каждом клиентском профиле. Не присылай секреты в collab-файлы.
C. Подтверди, что production Worker secrets/vars настроены по этому контракту, но ничего не разворачивай до отдельного решения Саши.
D. Подтверди, что все пять комнат доступны участникам согласно текущей canAccessRoom: all — всем; личная комната — владельцу и Саше.

Со стороны клиента сейчас не требуется менять формат Authorization или endpoint payloads. После твоего ответа проверю полный набор комнат/доставку и, если нужно, предложу отдельное изменение UI для выбора identity. Не сливать PR и не деплоить.
