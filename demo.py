"""Fictional in-memory workspace. No desktop, network or user files."""
from copy import deepcopy
from datetime import datetime, timedelta
from threading import RLock
from time import time
from uuid import uuid4

from direct import MSK, digest
from work import prepare

EXAMPLES = [
    ('Планетарий «Орбита»', 'Открыть летний лекторий', 'Проверяем программу первого вечера',
     'Провести репетицию под куполом', 'Лекций', '6', [
         ('Сценарий первого вечера', 'Начинаем с карты звёздного неба, затем показываем созвездия.'),
         ('Расстановка кресел', 'Выбрали полукруг с проходом по центру.'),
         ('Световая партитура', 'Оставили три сцены с плавным переходом.'),
         ('Вопросы зрителей', 'На вопросы отвели последние десять минут.'),
         ('Афиша', 'Выбрали иллюстрацию ночного города.'),
         ('Проверка проектора', 'Тестовая проекция прошла успешно.')]),
    ('Ботанический сад', 'Собрать маршрут по оранжерее', 'Выбраны растения для аудиогида',
     'Записать пробную экскурсию', 'Остановок', '8', [
         ('Голос экскурсии', 'Сравним две записи на месте.'),
         ('Маршрут', 'Начинаем у пруда и заканчиваем в зимнем саду.'),
         ('Сезон цветения', 'Добавили отдельный весенний маршрут.')]),
    ('Школа паруса', 'Подготовить занятие для новичков', 'Готова теория',
     'Согласовать расписание с инструктором', 'Групп', '3', [
         ('Первый выход', 'Начинаем с отработки узлов на берегу.'),
         ('Погодное окно', 'Зарезервировали два дня для практики.')])
]


class Demo:
    def __init__(self):
        self.guard = RLock()
        self.projects = []
        self.messages = {}
        self.requests = {}
        self.started = time()
        for index, (title, goal, status, step, metric, value, chats) in enumerate(EXAMPLES):
            project = self.project(title, goal, status, step, metric, value)
            for rank, (topic, result) in enumerate(chats):
                stamp = self.started - (rank * 86400 + index * 3900)
                self.add(project, topic, 'Что решили по теме «'+topic+'»?', result, stamp,
                         'ChatGPT' if rank == 2 else 'Codex', example=True)

    def project(self, title, goal='', status='Проект создан', step='Начать обсуждение', metric='', value=''):
        today = datetime.now(MSK).date()
        due = (today + timedelta(days=2+len(self.projects))).isoformat()
        brief = dict(goal=goal, status=status, decision='', next=step, date=today.isoformat(),
                     stage='Подготовка', note='', sources=[], history=[], archiveChats=[],
                     tasks=[dict(label=step,date=due,state='next')],
                     metrics=[dict(label=metric,value=value)] if metric else [])
        brief['version'] = digest(brief)
        row = dict(id=str(uuid4()), title=title, chats=[], brief=brief, day=today.isoformat(),
                   drive={}, errors=[], parent=None, also=[], event=None, excluded=0, started=self.started)
        self.projects.append(row)
        return row

    def add(self, project, title, question, answer, stamp, source='Codex', chat=None, example=False):
        if chat is None:
            chat = dict(id=str(uuid4()), title=title, source=source, demo=True, example=example,
                        snapshotOnly=source=='ChatGPT', url='#')
            project['chats'].append(chat)
            self.messages[chat['id']] = []
        items = self.messages[chat['id']]
        for role, text in [('user', question), ('assistant', answer)]:
            items.append(dict(n=len(items)+1, role=role, text=text, at=stamp, images=0, origin='Демо', example=example))
        chat.update(at=stamp, summary=answer, version=digest(items),
                    live=dict(id=str(uuid4()), state='done', end=stamp))
        project['chats'].sort(key=lambda c:-c['at'])
        return dict(id=chat['id'],turn=chat['live']['id'])

    def read(self):
        with self.guard:
            first, *rest = deepcopy(self.projects)
            return dict(first, projects=rest, version=digest(self.projects), demo=True)

    def history(self, key, before=None):
        with self.guard:
            rows = [m for m in self.messages[key] if before is None or m['n'] < before]
            return dict(items=rows[-20:], more=len(rows)>20, before=rows[-20]['n'] if len(rows)>=20 else 1)

    def answer(self, key):
        row = self.history(key)['items'][-1]
        return dict(status='completed', text=row['text'], at=row['at'], previous=False)

    def action(self, payload):
        if payload.get('confirmed') is not True:
            raise ValueError()
        req = payload['request']
        with self.guard:
            signature = digest(payload)
            if req in self.requests:
                old, result = self.requests[req]
                if old != signature:
                    raise ValueError()
                return result
            result = self.perform(payload)
            self.requests[req] = signature, result
            return result

    def perform(self, payload):
        action = payload.get('action','send')
        title = payload.get('title','').strip()
        if action in ('newProject','start') and not 0 < len(title) <= 100:
            raise ValueError()
        if action == 'newProject':
            if any(p['title'].casefold()==title.casefold() for p in self.projects):
                raise ValueError()
            return dict(group=self.project(title)['id'])
        text = payload['text'].strip()
        if not text or len(text)>32000:
            raise ValueError()
        files = prepare(payload.get('files', []))
        answer = 'Демо · сообщение принято локально. Вложений: '+str(len(files))+'.'
        for project in self.projects:
            if action=='start' and project['id']==payload['group']:
                return self.add(project,title,text,answer,time())
            if action=='send':
                for chat in project['chats']:
                    if chat['id']==payload['id'] and chat['version']==payload['version']:
                        return self.add(project,chat['title'],text,answer,time(),chat=chat)
        raise ValueError()
