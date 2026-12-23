# Независимый аудит содержания «Технический практикум»
22.12.2026 • Проверены исходники content/*.json. Рецензия учебного содержания, не сертификация продукта.

## Вывод
63 урока (15 архитектура, 12 SQL, 11 алгоритмы, 7 ОС, 8 сеть, 10 безопасность). Базовые объяснения в целом корректны, большинство примеров аккуратно маркируют упрощения, ответы соответствуют данным. Не обнаружен блокирующий дефект всей программы. Перед использованием как учебника исправить HIGH/MEDIUM ниже; LOW — по возможности. Не требуется переписывать весь курс. Матрица обозначает оценку конкретного содержания, а не полноту всей предметной области. Схемы проверялись по JSON, не по браузерному рендерингу.

## Метод и границы
- Прочитаны цели, explain, тексты основных/альтернативных шагов, значения узлов и метрик, варианты и индекс правильного ответа. Графы BFS/DFS проверены по рёбрам. Автоматически проверены уникальность узлов внутри шагов, наличие концов рёбер, диапазон координат и индекс quiz — нарушений нет.
- 70 уникальных URL переданы веб-поиску на открытие. Большинство вернули тематические страницы; часть RFC отдала только заголовок домена, поэтому HTTP-доступность на ПК и полный текст каждого источника не доказаны. Не утверждаю, что все документы прочитаны целиком. Ссылку FIPS 180-4 без параметров инструмент не открыл; поиск NIST подтвердил финал 2015. Для семантики сверял соответствующие разделы/аннотации, конкретные дополнительные источники ниже. Ссылки на книги авторов допустимы как первичные учебные источники, официальные RFC/документация предпочтительны для протоколов/СУБД.
- SQL — пересчёт ожидаемых строк вручную по заявленному датасету; сервер и GUI не запускал. EXPLAIN не имеет фиксированного expected по замыслу. Не проверены рендеринг, реализация движка, доступность интерфейса, реальные сетевые/нагрузочные замеры.

## Находки (цитаты из локальных JSON)

| ID | Приоритет | Цитата / наблюдение | Исправление и основание |
|---|---|---|---|
| ALG-01 algorithms/growth | MEDIUM | «Асимптотическая сложность описывает верхнюю границу роста» | Верхняя граница — O, нижняя Ω, точный порядок Θ; асимптотика в целом характеризует рост при увеличении n. Модели 1,log,n,n² сохранить. [Morin](https://www.opendatastructures.org/ods-python.pdf), раздел asymptotic notation. |
| ALG-02 algorithms/hash | MEDIUM | Шаг «Поиск 7»: Бакет 2=«7 → кофе», хотя прошлый шаг содержит «12, 7» и поиск не удаляет 12. | Оставить обе пары в бакете, выделить найденную 7; отдельно итог «кофе», сравнения=2. [Morin](https://www.opendatastructures.org/ods-python.pdf), hash tables/chaining. |
| ALG-03 algorithms/stack | MEDIUM | «Последним был добавлен C» при ячейке «Вершина (3)=·»; код top=3. | Назвать следующую свободную позицию, top — размер/индекс следующей вставки; активная вершина C (2), далее D (3), после pop C. [Python tutorial](https://docs.python.org/3/tutorial/datastructures.html). |
| ALG-04 algorithms/dfs | LOW | BFS явно называет рёбра двусторонними, DFS использует тот же граф, но не поясняет стрелки. | Добавить «граф неориентированный; стрелки условны» либо двунаправленные рёбра. [Graph traversal](https://opendatastructures.org/ods-python/12_3_Graph_Traversal.html). |
| ARCH-01 architecture/capacity | LOW | «В очереди 8», позже «24 ещё в работе или ожидании»; модель считает завершения дискретно, а не непрерывное расположение каждого запроса. | Последовательно использовать backlog «незавершённые»; для арифметики принять пакетный секундный шаг, обслуживание FIFO и оценочное ожидание. [Google SRE](https://sre.google/sre-book/addressing-cascading-failures/). |
| ARCH-02 architecture/queues | HIGH | «Для отправки внешних эффектов нужна отдельная надёжная стратегия, такая как idempotent API или transactional outbox», затем «Повторный платёж или отгрузка не возникли в этой модели». | Явно: один коммит локальной БД ≠ одна внешняя операция. Outbox обеспечивает надёжную публикацию, но допускает повтор, нужен стабильный idempotency key у внешнего исполнителя/дедупликация, reconciliation. Не давать ученику ложную гарантию «единственного платежа». [AWS SQS](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/standard-queues-at-least-once-delivery.html), [AWS retry](https://docs.aws.amazon.com/wellarchitected/latest/framework/rel05-bp03.html). |
| ARCH-03 architecture/cap | MEDIUM | «запросы блокируются или получают отказ» затем «может согласовать состояние и завершить запись x=1 с подтверждением». | Завершение исходной записи только если она оставалась ожидающей и не была окончательно отвергнута; иначе новый запрос с известным ключом идемпотентности/проверкой результата. CAP-объяснение корректно. [Gilbert/Lynch](https://groups.csail.mit.edu/tds/papers/Gilbert/Brewer6.pdf). |
| ARCH-04 architecture/replication | LOW | Документ 17 «warm-standby» вместе с current failover (на момент веб-проверки current редирект на 19). | Согласовать ветку версии, например обе ссылки /docs/current/ либо обе /docs/17/; в модели LSN 100/101 уже обозначены условными. [PostgreSQL](https://www.postgresql.org/docs/current/warm-standby.html). |
| NET-01 network/dns | MEDIUM | «shop.example.test» и «Резолвер спрашивает корневой сервер и сервер домена верхнего уровня»; .test зарезервирован, обычный публичный резолвер не должен искать авторитетный публичный домен .test. | Явно обозначить моделируемую изолированную иерархию с локальными root/TLD либо абстрактный публичный пример без реального разрешения. Добавить [RFC6761, §6.2](https://www.rfc-editor.org/rfc/rfc6761.html). |
| NET-02 network/udp | MEDIUM | «В приложении или выбрать другой транспорт»: ответ верный, но для собственного транспорта не упомянут контроль перегрузки. | Добавить безопасное ограничение повторов, congestion control, готовый надёжный транспорт предпочтителен. [RFC8085](https://www.rfc-editor.org/rfc/rfc8085.html). |
| NET-03 network/webhook | MEDIUM | «один раз»; «устойчивый учёт idempotency предотвращает двойное действие». | Уточнить атомарное предотвращение повторного бизнес-эффекта, не только ID во входной очереди; повтор возможен после сбоя worker, подписанное событие можно воспроизвести, применять согласованные правила timestamp/replay при поддержке источника. [OWASP Webhook Security](https://cheatsheetseries.owasp.org/cheatsheets/Webhook_Security_Cheat_Sheet.html), [GitHub](https://docs.github.com/en/webhooks/using-webhooks/validating-webhook-deliveries). |
| SEC-01 security/symmetric | HIGH | В альтернативном сценарии «Отправитель=может повторить безопасно» после повреждения C. | При повторной отправке того же N,C,T без повторного шифрования это сетевой повтор (отдельно контроль replay); при новом шифровании строго новый уникальный nonce с данным ключом. Урок уже объясняет уникальность nonce, но неоднозначная подпись схемы опасна. [NIST SP800-38D](https://csrc.nist.gov/pubs/sp/800/38/d/final). |
| SEC-02 security/postquantum | MEDIUM | В шаге «Декапсуляция» узел «Политика=ML-DSA: подписи», тогда как сценарий исключительно ML-KEM. | Показать «ML-KEM Decaps → общий секрет», ML-DSA отнести к отдельной подписи с ключами подписи, не условие самого decaps; добавить краткий самостоятельный шаг/сценарий подписи. [FIPS203](https://csrc.nist.gov/pubs/fips/203/final), [FIPS204](https://csrc.nist.gov/pubs/fips/204/final). |
| SEC-03 security/rsa | MEDIUM | Цель — отличить подпись, но единственный сценарий иллюстрирует OAEP; quiz проверяет подпись без демонстрации. | Добавить минимальную схему RSA-PSS: подписант закрытым ключом, проверяющий доверенным открытым; изменение сообщения → отказ. Не использовать «шифрование закрытым ключом». [RFC8017, §8.1](https://www.rfc-editor.org/rfc/rfc8017.html). |
| SEC-04 security/hash | LOW | Отпечаток показан префиксом ba7816bf…; текст говорит о полном сравнении. | В рисунке явно отметить, что совпадение префикса не является проверкой полного 256-битного хеша; показать доступный полный хеш. [NIST SHS](https://csrc.nist.gov/Projects/Hash-Functions/publications). |
| SEC-05 security/bitcoin | LOW | «На счёте симуляции UTXO» может создать впечатление модели счёта. | «Кошелёк контролирует один непотраченный выход на 100»; отметить, что один новый блок не означает необратимость. [Bitcoin paper](https://bitcoin.org/bitcoin.pdf). |
| OS-01 os/deadlock | LOW | «A может закончить»: подпись показывает, что A держит оба, текст уже сообщает освобождение обоих. | Разнести «захват обоих» и «освобождение» либо обозначить состояние «до освобождения». [OSTEP](https://pages.cs.wisc.edu/~remzi/OSTEP/threads-deadlock.pdf). |
| SQL-01 sql/transactions | LOW | «В SQLite одновременно работает только один пишущий сеанс» | «В рамках одной базы SQLite — лишь одна активная пишущая транзакция; режим журнала влияет на конкурентные чтения». Текущая формулировка достаточно близка. [SQLite transactions](https://sqlite.org/lang_transaction.html). |
| SQL-02 sql/index-plan | LOW | «SEARCH ... USING INDEX означает индексный поиск», возможен USING COVERING INDEX. | Добавить возможный USING COVERING INDEX, конкретный план зависит от версии; SCAN может проходить по индексу. [SQLite EQP](https://sqlite.org/eqp.html). |

## Матрица уроков
PASS = содержательно приемлем в заявленной модели; FIX = исправить указанную находку; PASS+ = полезная LOW поправка. Источник указан по тематической опоре (полное построчное соответствие каждого документа не доказано).

| Модуль / ID | Статус | Проверка цели, шага/данных, правильного ответа; опора |
|---|---|---|
| architecture/web-request | PASS | DNS TCP/TLS GET 200, reuse; quiz 0. MDN HTTP; HTTP/3 исключён. |
| architecture/capacity | PASS+ ARCH-01 | 14−10=4/с; 8/4=2с; 54−30=24; quiz 1. SRE, детерминированная модель. |
| architecture/scaling | PASS | min(200,180)=180; 240−180=60; quiz 1. SRE; независимые мощности условны. |
| architecture/load-balancer | PASS | 180/3=60, отказ 90+90, запас20; quiz 1. AWS ALB/SRE. |
| architecture/cache | PASS | TTL 30, t10 остаток20; 1250−1200=50; quiz 1. Redis cache-aside. |
| architecture/replication | PASS+ ARCH-04 | LSN100/101 условные, async lag/потеря коммита; quiz 0. PostgreSQL. |
| architecture/sharding | PASS | mod 3; 160+60+50, 210 завершено; 90 запас на других; quiz 1. AWS DynamoDB, учебный роутер не реализация DynamoDB. |
| architecture/queues | FIX ARCH-02 | 110−80=30; 300 через 10с; quiz 2 верен для атомарного локального эффекта. AWS SQS. |
| architecture/rate-limit | PASS | 130−100=30, 429, backlog60 за 2с; quiz 1. MS Azure/SRE/AWS. |
| architecture/circuit-breaker | PASS | closed→open→half-open→open/closed, пороги условны; quiz 0. MS Azure. |
| architecture/cap | FIX ARCH-03 | AP чтение 0 после подтверждения 1 нарушает linearizability; quiz 0. Gilbert/Lynch. |
| architecture/url-shortener | PASS | UNIQUE код, коллизия не перезаписывает, 302 Location; quiz 1. MDN/Redis. |
| architecture/news-feed | PASS | N записей IDs, hybrid, ACL; quiz 0. Meta Engineering + SQS, это не точная архитектура Meta. |
| architecture/chat | PASS | msg ID, durable commit, cursor, повтор payload; quiz 1. MDN WebSocket/SQS. |
| architecture/observability | PASS | 1/80=1,25%, 15/150=10%, 850мс, 1/150≈0,67%; quiz 1. Google SRE. |
| sql/select-columns | PASS | 5×2, ORDER BY id; quiz 1. SQLite SELECT/PostgreSQL queries. |
| sql/where-order-limit | PASS | 101,104; quiz 1. SELECT. |
| sql/distinct-and-set | PASS | 3 города, 5 пар; quiz 1. SELECT. |
| sql/inner-join | PASS | 4 строки, Анна дважды; quiz 1. SELECT. |
| sql/left-join-null | PASS | 6 строк, NULL Глеб/Дарья; quiz 1. SELECT. |
| sql/group-having | PASS | 2000,900 проходят, 400 нет; quiz 1. SELECT. |
| sql/subqueries | PASS | 3300/4=825, 101/104; quiz 1. SELECT. |
| sql/cte | PASS | 3 группы, область одного statement; quiz 1. SQLite WITH/PostgreSQL. |
| sql/window-ranking | PASS | Анна 1,2, остальные 1; quiz 1. SQLite windows/PostgreSQL. |
| sql/window-running-total | PASS | 1200,2000,2900,3300; quiz 0. Window functions. |
| sql/index-plan | PASS+ SQL-02 | 101,102; индекс не гарантия быстродействия; quiz 2. EQP/PostgreSQL EXPLAIN. |
| sql/transactions | PASS+ SQL-01 | pending→paid commit; rollback pending; quiz 1. SQLite transactions/PostgreSQL. |
| algorithms/growth | FIX ALG-01 | n²=16,64,256, quiz 1 верен. Morin. |
| algorithms/arrays | PASS | индекс2=27, сдвиги2, append41 без сдвига; quiz 0. Morin/Python. |
| algorithms/linked | PASS | new.next=prev.next перед перенаправлением; quiz 0. Morin. |
| algorithms/stack | FIX ALG-03 | LIFO pop D затем C; quiz 2 верен. Python/Morin. |
| algorithms/queue | PASS | FIFO A→B,C,D; quiz 1. Python deque. |
| algorithms/hash | FIX ALG-02 | mod5 12→2,7→2, сравнения2; quiz 1. Morin. |
| algorithms/tree | PASS | 40→60→50, 3 сравнения; quiz 0. Morin. |
| algorithms/bfs | PASS | A,B,C,D,E; расстояние2; quiz 1. Morin. |
| algorithms/dfs | PASS+ ALG-04 | A,B,D,E,C; quiz 0. Morin. |
| algorithms/sorting | PASS | insertion shifts 1+1+3=5; bubble comparisons6, swaps5; quiz 1. Morin. |
| algorithms/binary-search | PASS | mid2/4, index4; miss 2/4/3; quiz 0. Python bisect/Morin. |
| os/process-life | PASS | ready/running/blocked/ready/exit; quiz 0. OSTEP. |
| os/threads | PASS | shared address space/private stacks; quiz 1. OSTEP. |
| os/round-robin | PASS | completion C6,B9,A10; waits 4,6,5 avg5; FCFS avg4,33; quiz 2. OSTEP. |
| os/paging | PASS | 0x2034→VPN2+52; PFN5→0x5034=20532, PFN7→0x7034; quiz 1. OSTEP. |
| os/race | PASS | 10→9 vs правильные8; quiz 0. OSTEP. |
| os/mutex | PASS | critical section read-modify-write, 8; quiz 2. OSTEP/Python lock. |
| os/deadlock | PASS+ OS-01 | cycle L1/L2, order fixes; quiz 0. OSTEP. |
| network/dns | FIX NET-01 | TTL120, repeat30 cache; quiz 0. RFC1034/1035, дополнить RFC6761. |
| network/ip-routing | PASS | doc addresses, TTL3→2→1; quiz 1. RFC791/8200/5737. |
| network/tcp | PASS | SYN100, ACK101, SYN700, ACK701; 5 bytes ACK106; quiz 1. RFC9293. |
| network/udp | FIX NET-02 | 2 из 3, no retry; quiz 2. RFC768 + RFC8085. |
| network/tls13 | PASS | typical certificate handshake, identity mismatch reject; quiz 1. RFC9846/9525. |
| network/http-rest | PASS | GET safe, PUT idempotent intent, POST 201 in example; quiz 1. RFC9110/Fielding. |
| network/webhook | FIX NET-03 | signature raw body, retry dedup; quiz 1, ограничить гарантию. GitHub/OWASP. |
| network/websocket | PASS | HTTP/1.1 Upgrade 101, wss TLS, no poll; quiz 0. RFC6455. |
| security/hash | PASS+ SEC-04 | ba7816bf /88d4266f, trust full fingerprint; quiz 1. NIST FIPS180-4. |
| security/symmetric | FIX SEC-01 | GCM tag verify, nonce uniqueness; quiz 2. FIPS197/SP800-38D. |
| security/rsa | FIX SEC-03 | OAEP session key, PSS explanation/question, quiz 0. RFC8017. |
| security/diffie-hellman | PASS | 5^6 mod23=8; 5^15 mod23=19; shared 2; quiz 1. SP800-56A/RFC9846. |
| security/https-certs | PASS | hostname & expiry, verified channel not trustworthiness; quiz 2. RFC9525/9846. |
| security/wifi | PASS | WPA3/SAE local radio vs HTTPS; quiz 0. Wi-Fi Alliance original announcement + RFC9846. |
| security/bitcoin | PASS+ SEC-05 | 100=70+29+1, spent output invalid; quiz 1. Original paper. |
| security/postquantum | FIX SEC-02 | KEM not bulk encryption, quiz 2 correct. NIST203/204. |
| security/prompt-injection | PASS | document data, no authority, constrained tools; quiz 0. OWASP guidance. |
| security/skill-supply-chain | PASS | hash mismatch stops installation; quiz 1. NIST SSDF/OWASP. |

## Актуальность и источники
- [RFC 9846](https://www.rfc-editor.org/rfc/rfc9846.html) опубликован в июле 2026 и заменил RFC 8446 и RFC 5246. Отлично, что урок tls13 уже на него ссылается; 8446 обозначен исходным. [RFC 9525](https://www.rfc-editor.org/rfc/rfc9525.html) — актуальная привязка identity. RFC 9293 — TCP; RFC 9110 — semantics.
- [NIST FIPS 203](https://csrc.nist.gov/pubs/fips/203/final) и [FIPS 204](https://csrc.nist.gov/pubs/fips/204/final) — окончательные стандарты ML-KEM/ML-DSA. Следить за errata, не считать любые реализации взаимозаменяемыми.
- [NIST SP800-38D](https://csrc.nist.gov/pubs/sp/800/38/d/final) остаётся финальным; [предварительный пересмотр 2026](https://csrc.nist.gov/pubs/sp/800/38/d/r1/2prd) — не финальный новый стандарт. SHA-256 FIPS 180-4 по [каталогу NIST](https://csrc.nist.gov/Projects/Hash-Functions/publications) финал 2015; [решение пересмотреть](https://csrc.nist.gov/news/2023/decision-to-revise-fips-180-4) не отменяет алгоритм.
- MDN/SRE/Meta/учебники OSTEP/Morin являются подходящими образовательными/авторскими источниками; по CAP — оригинальное доказательство, по REST — диссертация Fielding. Meta не доказывает конкретную нашу fan-out модель; метки «учебная архитектура» сохранить.
- Рекомендуется добавить точные разделы стандартов вместо общих глав, особенно RFC6761 для .test, RFC8085 для UDP, NIST SP800-38D §8 для nonce. Python docs /3 и PostgreSQL /current динамически меняются; фиксировать версию при добавлении примеров, зависящих от версии. Для криптографии и сетей обновлять ссылки при фактической смене стандартов, не подменять финал черновиками.

## Педагогическая приёмка
Положительное: все 63 имеют учебную цель и объяснение правильного ответа, много альтернативных состояний, модели отделены от настоящих измерений. Ограничение: один вопрос на тему часто проверяет узнавание, не самостоятельное проектирование. Не считать прохождение квиза доказательством полного освоения. При дальнейшем развитии добавить по одной практической мини-задаче на модуль (расчёт capacity/прогноз отказа, самостоятельный SQL, изменение входного массива, таблица RR, объяснение трассы TCP, описание границ доверия). Не превращать это в условие выпуска базовой версии.

## Рекомендация к выпуску
Точечно поправить две HIGH и остальные MEDIUM. Повторно проверить соответствующие текстовые шаги, значения узлов и quiz. Остальные уроки можно сохранять в текущем виде. Никаких изменений содержимого в ходе аудита не внесено.

## Сводка и независимая перепроверка (22.12.2026)

- Матрица содержит ровно 63 уникальных идентификатора уроков, отсутствующих или лишних строк нет. PASS 44, PASS+ 8 (LOW), FIX 11 (2 HIGH + 9 MEDIUM). 19 конкретных находок; BLOCKER 0. Статусы относятся к оценке учебной модели; не означают, что каждое утверждение во всей теории сверено построчно. Полнота связи каждого утверждения с источниками — PARTIAL, доступность ссылок именно с ПК и рендеринг в рамках этого содержательного аудита — UNKNOWN.
- В 63 уроках 114 ссылок, 70 уникальных URL. 69 дали веб-ответы/страницы, часть — только заголовки; один исходный URL FIPS 180-4 не открылся инструментом, публикация подтверждена каталогом NIST. Это не 70 полностью прочитанных документов.
- ARCH-02 дополнительно подтверждён первичным руководством [AWS Transactional outbox](https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/transactional-outbox.html), Issues and considerations: возможны дубли событий, потребитель должен быть идемпотентен. Не ошибка самого программного продукта, а риск ошибочного обучения.
- SEC-01 дополнительно подтверждён [NIST SP 800-38D, раздел 8 и приложение D](https://nvlpubs.nist.gov/nistpubs/Legacy/SP/nistspecialpublication800-38d.pdf): уникальность IV при данном ключе и отдельная защита от повторной доставки. Текст темы уже предупреждает о nonce; нужно устранить двусмысленность схемы, не объявлять всю тему неверной.
- NET-01 дополнительно подтверждён [RFC 6761 §6.2](https://www.rfc-editor.org/rfc/rfc6761.html), NET-02 — [RFC 8085](https://www.rfc-editor.org/rfc/rfc8085.html). RFC 9846 и FIPS 203/204 также сверены с официальными публикациями.
- Методическая рекомендация INFO: позиции правильных ответов (начиная с первой): 19, 35, 9; это не ошибка ключей, но при наращивании практикума полезно перемешивать варианты и заменять явно неправдоподобные дистракторы. Не требует переопределения приоритетов.
