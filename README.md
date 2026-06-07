# NoteUI

Фронтенд разделен на отдельные страницы:
- `register.html` — регистрация
- `login.html` — вход
- `index.html` — главная (заметки)
- `profile.html` — профиль и привязка Telegram

## Настройка API
Создайте `.env`:

```env
VITE_API_BASE=/api
VITE_API_TARGET=http://localhost:8100
```

- `VITE_API_BASE` — базовый префикс запросов во фронте
- `VITE_API_TARGET` — куда Vite proxy отправляет `/api/*` в dev-режиме

## Запуск
```bash
npm install
npm run serve
```

## Production build
```bash
npm run build
npm run preview
```
# Records-UI
