# React 19 + TypeScript + Vite — корпоративный шаблон

Стартовый шаблон для фронтенд-проектов на React 19. В проекте настроены TypeScript, Vite, корпоративная UI-библиотека, тесты, линтинг, форматирование, Docker-сборка и Helm chart.

## Стек

| Инструмент          | Версия     | Назначение                        |
| ------------------- | ---------- | --------------------------------- |
| React               | 19.2       | UI                                |
| TypeScript          | 5.x        | Статическая типизация             |
| Vite                | 8.x        | Сборка и dev-сервер               |
| `svs-react-ui`      | 13.x       | Корпоративные компоненты и темы   |
| Vitest              | 4.x        | Запуск тестов                     |
| Testing Library     | 16.x       | Тестирование React-компонентов    |
| ESLint              | 9.x        | Проверка кода, flat config        |
| Prettier            | 3.x        | Форматирование                    |
| Sass                | 1.x        | SCSS и CSS Modules                |
| Husky + lint-staged | 9.x / 16.x | Git-хуки и проверка staged-файлов |

## Требования

- Node.js 22.18 или новее в ветке 22; для ветки 24 — версия 24.11 или новее
- npm 10+
- доступ к корпоративному npm-репозиторию из `.npmrc`

## Быстрый старт

```bash
npm ci
npm run dev
```

Dev-сервер по умолчанию доступен по адресу <http://localhost:5173>.

## Команды

| Команда                   | Описание                                      |
| ------------------------- | --------------------------------------------- |
| `npm run dev`             | Запустить dev-сервер                          |
| `npm run build`           | Проверить типы и собрать приложение в `dist/` |
| `npm run serve`           | Локально открыть production-сборку            |
| `npm test`                | Один раз запустить все тесты                  |
| `npm run test:watch`      | Запустить тесты в watch-режиме                |
| `npm run type-check`      | Проверить типы без сборки                     |
| `npm run lint`            | Проверить ESLint и форматирование             |
| `npm run lint:fix`        | Исправить ошибки ESLint и форматирование      |
| `npm run lint:es`         | Запустить только ESLint                       |
| `npm run lint:es:fix`     | Запустить ESLint с автоисправлением           |
| `npm run lint:format`     | Проверить форматирование через Prettier       |
| `npm run lint:format:fix` | Переформатировать файлы через Prettier        |

## Структура проекта

```text
src/
├── assets/
│   ├── css/              # Глобальные стили
│   └── images/           # Статические изображения
├── components/           # React-компоненты и их тесты
├── main.tsx              # Точка входа
├── setupTests.ts         # Настройка тестового окружения
└── vite-env.d.ts         # Типы Vite
jest/
└── mockSvg.tsx           # Мок SVG для тестов
.helm/                    # Helm chart и values
```

## Алиас путей

Алиас `~` указывает на каталог `src/` и настроен одновременно в Vite и TypeScript:

```ts
import '~/assets/css/index.css'
```

## Стили и темы

Компоненты могут использовать SCSS-модули:

```ts
import styles from './Component.module.scss'
```

Для темизации подключён `DefaultThemeProvider` из `svs-react-ui`. При добавлении цветов используй токены дизайн-системы вместо захардкоженных значений:

```css
color: var(--theme-text-body);
background-color: var(--theme-background-primary);
border-color: var(--theme-border-primary);
```

## Тесты

Тесты запускаются через Vitest в окружении `jsdom`. Матчеры `@testing-library/jest-dom` подключаются в `src/setupTests.ts`.

Файлы тестов размещаются рядом с исходным кодом:

```text
src/**/*.test.{ts,tsx}
src/**/*.spec.{ts,tsx}
```

Пример запуска одного файла:

```bash
npm test -- src/components/App.test.tsx
```

## Git-хук и проверки перед коммитом

Husky устанавливает Git hook через `prepare`-скрипт после `npm install` или `npm ci`. Перед каждым коммитом lint-staged запускает ESLint и Prettier только для staged-файлов.

Тесты и проверку типов нужно запускать отдельно:

```bash
npm run type-check
npm test
```

## Сборка и деплой

Production-сборка создаётся в `dist/`:

```bash
npm run build
```

Для локальной сборки Docker-образа:

```bash
docker build -t app-name .
```

Nginx раздаёт содержимое `dist/` на порту `8080`.

## Поддержка браузеров

Используется стандартный набор современных браузеров Vite. Если проекту нужна поддержка устаревших браузеров, добавь `@vitejs/plugin-legacy` и зафиксируй целевые версии отдельно.
