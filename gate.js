'use strict';
// Translate interface strings only. Project data stays in its original language.
const atlasLanguage = (() => {
  const labels = {
  "Без проекта": "No project",
  "Нет подтверждённых решений": "No confirmed decisions",
  "Обсуждения проекта. Управленческая сводка пока не подтверждена.": "Project discussions. The summary has not been confirmed yet.",
  "Служебный чат · открыть в Codex": "Service chat · open in Codex",
  "Архивная ссылка. Чат не восстановлен в рабочем списке.": "Archived link. This chat is outside the active list.",
  "Открыть историю в ChatGPT": "Open history in ChatGPT",
  "Где мы сейчас": "Current status",
  "Следующий шаг": "Next step",
  "Цель": "Goal",
  "По материалам проекта": "Project materials",
  "Последнее подтверждённое изменение": "Last confirmed change",
  "Ждём ответа": "Awaiting reply",
  "Из последних ответов Codex": "Recent Codex replies",
  "Из ответа · ": "From reply · ",
  "Итог ждёт подтверждения.": "Summary pending confirmation.",
  "Включить дневной режим": "Switch to day mode",
  "Включить вечерний режим": "Switch to night mode",
  "Привязки проектов": "Project links",
  "Журнал Telegram": "Telegram log",
  "Журнал проекта": "Project log",
  "чат": "chat",
  "чата": "chats",
  "чатов": "chats",
  "Есть пробелы": "Missing data",
  "Нужна сверка": "Review needed",
  "Авто · 15 с": "Auto · 15s",
  "Открыть проект · ": "Open project · ",
  "Нет чатов": "No chats",
  "Последняя активность": "Last activity",
  "Открыть сводку проекта": "Open project summary",
  "Чаты · ": "Chats · ",
  "Открыть": "Open",
  "Перейти · ": "Go to · ",
  "Источники": "Sources",
  "Сводка": "Summary",
  "Браузер не разрешил сохранить порядок проектов.": "Your browser could not save the project order.",
  "Перетащите проект или используйте стрелки, чтобы изменить порядок": "Drag or use the arrow keys to reorder projects",
  "Переместить проект · ": "Move project · ",
  "Создание проекта": "Create a project",
  "Название проекта": "Project name",
  "Отмена": "Cancel",
  "Создать": "Create",
  "Новый проект": "New project",
  "В деморежиме проект доступен до остановки сервера. В рабочем режиме будет создана папка и проект Codex.": "Demo projects last until the server stops. Live mode creates a folder and a Codex project.",
  "Создаём проект…": "Creating project…",
  "Проверьте название. Такое имя уже занято или содержит недопустимые символы.": "Check the name. It may be taken or contain invalid characters.",
  "Проверьте подключение Codex и список проектов перед повтором.": "Check your Codex connection and project list before retrying.",
  "Решение · ": "Decision · ",
  "проект": "project",
  "проекта": "projects",
  "проектов": "projects",
  "Для перестановки сбросьте поиск и фильтр": "Clear search and filters to reorder",
  "Тяните за ⠿, чтобы переместить проект": "Drag ⠿ to move a project",
  "＋ Новый проект": "＋ New project",
  "Вернуть по активности": "Sort by activity",
  "Ничего не найдено. Измените поиск или источник.": "No matches. Try a different search or source.",
  "Все проекты": "All projects",
  "Найти чат": "Find a chat",
  "Проект или чат": "Project or chat",
  "Общий чат · ": "Shared chat · ",
  "Связь · ": "Related · ",
  "＋ Новый чат": "＋ New chat",
  "Материалы · ": "Resources · ",
  "Развернуть сводку": "Expand summary",
  "Нет данных": "No data",
  "Ранее · ": "Earlier · ",
  "Есть новая активность. Итог ждёт подтверждения.": "New activity. Summary pending confirmation.",
  "В очереди · проверка каждые 15 мин": "Queued · checked every 15 min",
  "Передаю в ChatGPT…": "Sending to ChatGPT…",
  "Отправлено · жду ответ": "Sent · awaiting reply",
  "Отправка не подтверждена · автоповтора нет": "Delivery unconfirmed · no automatic retry",
  "В ветке другой вопрос · проверьте ответ": "Another question in this thread · check the reply",
  "Очередь истекла · не отправлено": "Queue expired · not sent",
  "Ветка изменилась · не отправлено": "Thread changed · not sent",
  "Получен ответ ChatGPT": "ChatGPT replied",
  "Ответ прерван": "Reply interrupted",
  "Нет нового текстового ответа": "No new text reply",
  " · Откройте «Чат»": " · Open Chat",
  "Данные устарели · ждём сверку": "Out of date · awaiting sync",
  "Ждём подключения · проверка каждые 15 мин": "Waiting for connection · checked every 15 min",
  "ChatGPT отвечает…": "ChatGPT is responding…",
  "Новый ответ в ветке": "New reply in thread",
  "Нет свежих данных": "No recent data",
  "Предыдущий ответ": "Previous reply",
  " МСК": " MSK",
  "Фрагмент": "Excerpt",
  "Ожидаем синхронизацию ChatGPT.": "Waiting for ChatGPT to sync.",
  "Текстового ответа нет.": "No text reply.",
  "Ожидаем завершения ответа.": "Waiting for the reply to finish.",
  "Ответ недоступен. Обновите страницу карты.": "Reply unavailable. Refresh the map.",
  "Ответ": "Reply",
  "Загружаю ответ…": "Loading reply…",
  "Проверяю адресата…": "Checking recipient…",
  "Ветка изменилась или занята. Проверьте черновик.": "Thread changed or busy. Check your draft.",
  "В очереди Codex": "Queued in Codex",
  "В очереди · запуск ещё не подтверждён": "Queued · start not yet confirmed",
  "Codex недоступен. Текст сохранён в плитке.": "Codex unavailable. Draft saved in the card.",
  "Статус неизвестен. Проверьте оригинал ↗": "Status unknown. Check original ↗",
  "Написать в ": "Message ",
  "Сообщение · ": "Message · ",
  "Отправить в ": "Send to ",
  "В этой ветке ChatGPT запустится модель. Проверка раз в 15 мин. До отправки оставьте сервер карты и Codex включёнными. Остановка сервера очистит очередь.": "This runs a model in ChatGPT. Checks run every 15 minutes. Keep the map server and Codex running until sent. Stopping the server clears the queue.",
  "Сообщение продолжит эту ветку и может запустить работу модели.": "This continues the thread and may run a model.",
  "Отправить": "Send",
  "Демо": "Demo",
  "Показать пример": "Show example",
  "Открыть в ": "Open in ",
  "Чат": "Chat",
  " · История и файлы": " · History and files",
  "Чат · ": "Chat · ",
  "Это предыдущий итог. Новая активность ждёт сверки.": "Previous summary. New activity is pending review.",
  "Демо · учебный пример": "Demo · sample chat",
  "Снимок · прямая отправка выключена": "Snapshot · sending disabled",
  "Ранее": "Earlier",
  "Новая активность ждёт сверки": "New activity pending review",
  "Источники · ": "Sources · ",
  "Сводка · ": "Summary · ",
  "Открыть полную сводку": "Open full summary",
  "Обзор": "Overview",
  "Все чаты · ": "All chats · ",
  "Задачи": "Tasks",
  " · сводка проекта": " · project summary",
  "Открытые задачи": "Open tasks",
  "В сводке нет подтверждённых открытых сроков.": "No confirmed deadlines in this summary.",
  "Просрочено · ": "Overdue · ",
  "Сегодня · ": "Today · ",
  "Итоги всех чатов →": "All chat summaries →",
  "Все задачи и источники ↗": "All tasks and sources ↗",
  "Чатов по этому запросу нет. Измените поиск или источник.": "No chats found. Try a different search or source.",
  "Свежесть источников": "Source updates",
  "Нет связи с локальным сервером": "Cannot reach local server",
  "Проверьте окно запуска карты.": "Check the map server window.",
  "Даты чатов Codex проверяются локально каждые 15 секунд. Дату подтверждённой сводки показываем отдельно.": "Codex message dates are checked locally every 15 seconds. The confirmed summary date is shown separately.",
  "Последний чат · ": "Latest chat · ",
  " итогов ждут проверки · недоступно ": " summaries pending review · unavailable ",
  "Из прежней карты · ": "From previous map · ",
  "Решения из чатов": "Decisions from chats",
  "Напишите в чате проекта отдельной строкой «Решили: …» или «Утверждаю: …». Вопросы и предложения не записываются.": "Use “Decided: …” or “Approved: …” on a separate line in a project chat. Questions and suggestions are excluded.",
  "Новое в источниках": "Source changes",
  "Версия изменилась. Содержание сводки требует отдельного подтверждения.": "Version changed. Review the summary separately.",
  "Проект": "Project",
  "Последний источник от ": "Latest source dated ",
  "Сводка на ": "Summary as of ",
  " · Координатор — ": " · Coordinator — ",
  "Итоги всех чатов · ": "All chat summaries · ",
  "Текстовая сводка проекта": "Project notes",
  "Статус": "Status",
  "Ближайший шаг": "Next step",
  "Открытые задачи и сроки": "Open tasks and deadlines",
  "По сводке от ": "Based on the summary dated ",
  ". Сроки по Москве. Выполнение после сверки неизвестно.": ". Deadlines use Moscow time. Later completion is unverified.",
  " · Сегодня": " · Today",
  "Просрочено по снимку · ": "Overdue at snapshot · ",
  "Нет подтверждённых открытых сроков.": "No confirmed deadlines.",
  "Ключевые показатели": "Key metrics",
  "Последние решения и события": "Recent decisions and events",
  "Риски и открытые вопросы": "Risks and open questions",
  "Ожидаются подтверждения. ": "Awaiting confirmation. ",
  "Архив сводок · ": "Summary archive · ",
  "Архив карточек чатов · ": "Chat card archive · ",
  "Архивный снимок. Для актуальной переписки откройте оригинал.": "Archived snapshot. Open the original for the latest conversation.",
  "Проверить свежесть данных ›": "Check for updates ›",
  "Сводка ждёт сверки": "Summary pending review",
  "Изменились данные или версия списка задач. Прежние сроки скрыты.": "Data or task list changed. Prior deadlines are hidden.",
  "Автообновление на Mac": "Automatic updates on Mac",
  "Каждые 15 секунд сервер проверяет даты сообщений Codex.": "The server checks Codex message dates every 15 seconds.",
  "Нет доступа": "No access",
  "Изменение обнаружено": "Change detected",
  "Зафиксировано автоматически. Смена версии документа сама по себе не подтверждает новое решение.": "Recorded automatically. A document version change alone does not confirm a new decision.",
  " · Последнее сообщение пользователя": " · Last user message",
  "Нет доступных данных": "Data unavailable",
  "Telegram · рабочая группа": "Telegram · work group",
  " · Версия документа": " · Document version",
  "Открыть документ": "Open document",
  "Последний источник": "Latest source",
  "Сводка проекта": "Project summary",
  "Доступны ссылки на оригиналы. Дата обновления списка не подтверждает актуальность итогов.": "Original links are available. Updating the list does not verify its summaries.",
  "ChatGPT · каждые 15 минут": "ChatGPT · every 15 minutes",
  "Доступно веток — ": "Available threads — ",
  ". Последняя проверка — ": ". Last checked — ",
  "ожидается": "pending",
  ". Передача через Codex работает при включённом Mac. Сводки обновляются отдельно.": ". Codex transfers require your Mac to be on. Summaries update separately.",
  "Полнота": "Coverage",
  "Вне доступа из разрешённого списка — ": "Allowed but inaccessible — ",
  ". Ожидают сверки итогов — ": ". Summaries pending review — ",
  "Версия ": "Version ",
  " · Сводка ": " · Summary ",
  "Сервер перезапущен · проверьте отправку": "Server restarted · check delivery",
  "Свежесть источников · ": "Source updates · ",
  "Ошибка": "Error",
  "Нет связи с картой. Повторная попытка через 5 секунд.": "Map unreachable. Retrying in 5 seconds.",
  "Готово": "Done",
  "В работе": "Running",
  "Нужно решение": "Decision needed",
  "Остановлено": "Stopped",
  "Новый чат": "New chat",
  "Проверьте Codex": "Check Codex",
  "Нет статуса": "No status",
  "Чат недоступен": "Chat unavailable",
  "Загрузить предыдущие": "Load earlier messages",
  "Вы": "You",
  "Изображения · ": "Images · ",
  "Здесь появится переписка.": "Messages will appear here.",
  "История недоступна. Проверьте соединение.": "History unavailable. Check your connection.",
  "Принято Codex": "Accepted by Codex",
  "Остановить": "Stop",
  "Остановить текущую работу?": "Stop the current task?",
  "Подтвердите в Codex ↗": "Confirm in Codex ↗",
  "Подтвердить отправку": "Confirm sending",
  "Подтвердить": "Confirm",
  "Передаю в Codex…": "Sending to Codex…",
  "Оригинал": "Original",
  "Проверьте версию чата, имя и формат файлов. Автоповтора нет.": "Check the chat version, name and file types. No automatic retry.",
  "Нет подтверждения. Проверьте оригинал перед повтором.": "No confirmation. Check the original before retrying.",
  "Назад": "Back",
  "Закрыть чат": "Close chat",
  "Название чата": "Chat title",
  "Чат появится в этом проекте после первого сообщения. Перед запуском вы увидите текст и список файлов.": "The chat appears after your first message. Review the text and files before sending.",
  "Сообщение для Codex": "Message Codex",
  "＋ Файлы": "＋ Files",
  "До 5 файлов, всего до 20 МБ": "Up to 5 files, 20 MB total",
  "Создать и отправить": "Create and send",
  "Демо · ": "Demo · ",
  "Локальные копии для Codex · ": "Local copies for Codex · ",
  "Учебный ответ без обращения к модели.": "Simulated reply. No model is called.",
  "Запустится Codex. Расходуются токены.": "This will run Codex and use tokens.",
  "Сеанс завершён. Введите новый код.": "Session ended. Enter a new code.",
  "Вход не выполнен. Проверьте запуск карты и получите новый код в Терминале.": "Sign-in failed. Check the server and get a new code from Terminal.",
  "Не удалось загрузить демоверсию. Обновите страницу.": "Could not load the demo. Refresh the page.",
  "Вход в Atlas.OG": "Sign in to Atlas.OG",
  "Введите одноразовый код из окна Терминала, где запущена карта. Для нового кода нажмите Enter в том окне.": "Enter the one-time code from the Terminal window running the map. Press Enter there for a new code.",
  "Одноразовый код": "One-time code",
  " Запомнить этот браузер на 90 дней": " Remember this browser for 90 days",
  "Открыть карту": "Open map",
  "Каждое открытие продлевает срок. Без галочки вход действует 12 часов. 🔒 завершает сеанс во всех вкладках. Несохранённые черновики исчезнут.": "Each visit extends the session. Leave unchecked for 12 hours of access. 🔒 signs out all tabs and discards unsaved drafts.",
  "Карта": "Map",
  "Плитки": "Grid",
  "Дерево": "Tree",
  "Источник": "Source",
  "Все чаты": "All chats",
  "Заблокировать карту": "Lock map",
  "Загрузка…": "Loading…",
  "Вечерний режим": "Evening mode",
  "Вечер": "Evening",
  "День": "Day",
  "Карта чатов": "Chat map",
  "Предыдущий чат": "Previous chat",
  "Следующий чат": "Next chat",
  "Уменьшить": "Zoom out",
  "Увеличить": "Zoom in",
  "Показать все кольца": "Show all rings",
  "К проекту и последнему чату": "Go to project and latest chat",
  "Вернуть к центру": "Recenter",
  "Закрыть": "Close",
  "Работа с Codex": "Work with Codex",
  "Демо · вымышленные данные · без отправки в ИИ": "Demo · fictional data · no AI requests",
  "Планетарий «Орбита»": "Orbit Planetarium",
  "Открыть летний лекторий": "Launch the summer lecture series",
  "Проверяем программу первого вечера": "Reviewing the opening night program",
  "Провести репетицию под куполом": "Rehearse under the dome",
  "Лекций": "Lectures",
  "Сценарий первого вечера": "Opening night script",
  "Начинаем с карты звёздного неба, затем показываем созвездия.": "Start with a star chart, then show the constellations.",
  "Расстановка кресел": "Seating plan",
  "Выбрали полукруг с проходом по центру.": "Arrange the chairs in a semicircle with a central aisle.",
  "Световая партитура": "Lighting cues",
  "Оставили три сцены с плавным переходом.": "Keep three scenes with smooth transitions.",
  "Вопросы зрителей": "Audience Q&A",
  "На вопросы отвели последние десять минут.": "Reserve the last ten minutes for questions.",
  "Афиша": "Poster",
  "Выбрали иллюстрацию ночного города.": "Use a nighttime city illustration.",
  "Проверка проектора": "Projector test",
  "Тестовая проекция прошла успешно.": "The test projection went well.",
  "Ботанический сад": "Botanical Garden",
  "Собрать маршрут по оранжерее": "Plan a greenhouse tour",
  "Выбраны растения для аудиогида": "Plants selected for the audio guide",
  "Записать пробную экскурсию": "Record a sample tour",
  "Остановок": "Stops",
  "Голос экскурсии": "Tour narrator",
  "Сравним две записи на месте.": "Compare two recordings on site.",
  "Маршрут": "Route",
  "Начинаем у пруда и заканчиваем в зимнем саду.": "Start at the pond and finish in the winter garden.",
  "Сезон цветения": "Flowering season",
  "Добавили отдельный весенний маршрут.": "Added a separate spring route.",
  "Школа паруса": "Sailing School",
  "Подготовить занятие для новичков": "Plan a beginner lesson",
  "Готова теория": "Theory section ready",
  "Согласовать расписание с инструктором": "Confirm the schedule with the instructor",
  "Групп": "Groups",
  "Первый выход": "First sail",
  "Начинаем с отработки узлов на берегу.": "Practice knots on shore first.",
  "Погодное окно": "Weather window",
  "Зарезервировали два дня для практики.": "Reserved two days for practice.",
  "Что решили по теме «": "What did we decide about “",
  "Проект создан": "Project created",
  "Начать обсуждение": "Start a discussion",
  "Подготовка": "Preparation",
  "Демо · сообщение принято локально. Вложений: ": "Demo · message received locally. Attachments: ",
  "Что решили по теме «Сценарий первого вечера»?": "What did we decide about “Opening night script”?",
  "Что решили по теме «Расстановка кресел»?": "What did we decide about “Seating plan”?",
  "Что решили по теме «Световая партитура»?": "What did we decide about “Lighting cues”?",
  "Что решили по теме «Вопросы зрителей»?": "What did we decide about “Audience Q&A”?",
  "Что решили по теме «Афиша»?": "What did we decide about “Poster”?",
  "Что решили по теме «Проверка проектора»?": "What did we decide about “Projector test”?",
  "Что решили по теме «Голос экскурсии»?": "What did we decide about “Tour narrator”?",
  "Что решили по теме «Маршрут»?": "What did we decide about “Route”?",
  "Что решили по теме «Сезон цветения»?": "What did we decide about “Flowering season”?",
  "Что решили по теме «Первый выход»?": "What did we decide about “First sail”?",
  "Что решили по теме «Погодное окно»?": "What did we decide about “Weather window”?"
};
  const key = 'atlas.language';
  let lang = 'ru';
  try { if (localStorage.getItem(key) === 'en') lang = 'en'; } catch {}
  document.documentElement.lang = lang;
  const text = value => lang === 'en' && Object.hasOwn(labels,value) ? labels[value] : value;
  function bind(root) {
    if (!root) return;
    const changes = [];
    // Capture only static nodes, before any user content enters the workspace.
    for (const node of [root,...root.querySelectorAll('*')]) {
      for (const attr of ['placeholder','title','aria-label']) {
        const value = node.getAttribute(attr);
        if (value && Object.hasOwn(labels,value)) changes.push(()=>node.setAttribute(attr,text(value)));
      }
      for (const child of node.childNodes) {
        if (child.nodeType !== Node.TEXT_NODE || !Object.hasOwn(labels,child.data)) continue;
        const original = child.data;
        changes.push(()=>{child.data=text(original)});
      }
    }
    const button = root.querySelector('.language');
    function paint() {
      document.documentElement.lang = lang;
      for (const change of changes) change();
      button.title = lang === 'ru' ? 'Switch to English' : 'Переключить на русский';
      button.setAttribute('aria-label',button.title);
    }
    button.onclick = () => {
      lang = lang === 'ru' ? 'en' : 'ru';
      try { localStorage.setItem(key,lang); } catch {}
      paint();
      window.dispatchEvent(new Event('atlas-language'));
    };
    paint();
  }
  return {bind,text};
})();
const uiText = atlasLanguage.text;

const mapRequest=(()=>{
  const demo=document.body.dataset.demo==='true';
  const form=document.getElementById('gate'),field=form?.querySelector('input');
  atlasLanguage.bind(form);
  const json={'Content-Type':'application/json','X-Map':'1'};
  const storageKey='map.resume.v1';
  let key='',proof='',expires=0;
  function saved(){
    try{return localStorage.getItem(storageKey)}catch{return null}
  }
  function forget(value){
    if(value&&saved()===value){
      try{localStorage.removeItem(storageKey)}catch{}
    }
  }
  async function lock(notify=true){
    if(!key)return;
    const auth='Bearer '+key;
    key='';
    document.body.replaceChildren();
    forget(proof);
    if(notify){
      try{
        await fetch('/lock',{method:'POST',headers:{...json,Authorization:auth},body:'{}',
          keepalive:true,redirect:'error',signal:AbortSignal.timeout(4000)});
      }catch{}
    }
    location.replace('/');
  }
  async function request(path,options={}){
    if(!['/api','/history','/work','/send','/answer','/layout.js','/map.js','/desk.js'].includes(path))throw Error();
    if(demo)return fetch(path,{...options,redirect:'error',credentials:'omit',cache:'no-store'});
    if(!key||Date.now()>=expires){lock();throw Error()}
    const r=await fetch(path,{...options,redirect:'error',credentials:'omit',cache:'no-store',
      headers:{...options.headers,Authorization:'Bearer '+key}});
    if(r.status===403){lock(false);throw Error()}
    return r;
  }
  async function load(path){
    const r=await request(path);
    if(!r.ok)throw Error();
    const script=document.createElement('script');
    script.src=URL.createObjectURL(await r.blob());
    try{
      await new Promise((resolve,reject)=>{
        script.onload=resolve;script.onerror=reject;document.head.append(script);
      });
    }finally{URL.revokeObjectURL(script.src);script.remove()}
  }
  async function showWorkspace(){
      document.body.replaceChildren(document.getElementById('workspace').content.cloneNode(true));
      atlasLanguage.bind(document.body);
      document.addEventListener('focusin',event=>{
        if(event.target.matches('input,textarea'))event.target.autocomplete='off';
      });
      const lockButton=document.getElementById('lockMap');
      if(demo)lockButton.remove();
      else lockButton.onclick=()=>lock();
      for(const path of ['/layout.js','/map.js','/desk.js'])await load(path);
      window.dispatchEvent(new Event('map-ready'));
  }
  async function enter(resume){
    field.disabled=true;
    form.hidden=!!resume;
    try{
      const body=JSON.stringify(resume?{proof:resume}:{code:field.value.trim(),trust:document.getElementById('rememberBrowser').checked});
      field.value='';
      const r=await fetch(resume?'/session/restore':'/login',{method:'POST',headers:json,body,
        redirect:'error',credentials:'same-origin',signal:AbortSignal.timeout(6000)});
      if(!r.ok){
        if(resume&&r.status===403)forget(resume);
        throw Error();
      }
      const session=await r.json();
      if(!session.proof||!session.key||!Number.isFinite(session.expires))throw Error();
      if(resume&&saved()!==resume)return location.reload();
      ({key,proof,expires}=session);
      if(!resume){
        try{localStorage.setItem(storageKey,proof)}catch{}
      }
      const check=()=>{if(Date.now()>=expires)lock()};
      function scheduleExpiry(){
        if(Date.now()>=expires)return lock();
        setTimeout(scheduleExpiry,Math.min(2147483647,expires-Date.now()+1));
      }
      scheduleExpiry();
      document.addEventListener('visibilitychange',check);
      addEventListener('storage',event=>{
        if((event.key===storageKey||event.key===null)&&saved()!==proof)lock(false);
      });
      addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
      await showWorkspace();
    }catch{
      if(key)return lock();
      form.hidden=false;
      field.disabled=false;field.focus();
      form.querySelector('[role=alert]').textContent=resume?uiText('Сеанс завершён. Введите новый код.'):uiText('Вход не выполнен. Проверьте запуск карты и получите новый код в Терминале.');
    }
  }
  if(demo){
    showWorkspace().catch(()=>{
      document.body.textContent=uiText('Не удалось загрузить демоверсию. Обновите страницу.');
    });
    return request;
  }
  form.onsubmit=e=>{
    e.preventDefault();
    if(!field.disabled)enter(null);
  };
  const resume=saved();
  if(resume)enter(resume);
  return request;
})();
