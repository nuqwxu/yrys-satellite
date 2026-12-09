# YRYS Satellite

Школьный экспериментальный CubeSat, поднимаемый стратосферным аэростатом. Проект для конкурса Satellite Launch.

## Содержимое репозитория

| Папка | Что внутри |
|---|---|
| [`mission-control/`](mission-control/) | Веб-приложение YRYS Mission Control — симулятор полёта и центр управления (React, TypeScript, Three.js, Leaflet, Recharts) |

Остальные материалы проекта (прошивки, схемы, данные полётов, документы) добавляются отдельными папками рядом.

## Сайт

https://nuqwxu.github.io/yrys-satellite/ — веб-приложение Mission Control (GitHub Pages, ветка `gh-pages`).
Обновить сайт после изменений: `./scripts/deploy-pages.sh`.

## Запуск веб-приложения локально

```bash
cd mission-control
npm install
npm run dev        # http://localhost:5173
```
