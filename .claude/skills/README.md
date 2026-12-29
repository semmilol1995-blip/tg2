# Скіли дизайну й анімації

Сторонні скіли для Claude. На роботу бота не впливають, залежностей у `package.json` не додають.

| Папка | Джерело | Версія | Ліцензія |
|---|---|---|---|
| `impeccable` | https://github.com/pbakaus/impeccable (`plugin/skills`) | 4.13.22, 627cccb | Apache 2.0 |
| `design-taste-frontend` | https://github.com/Leonxlnx/taste-skill (компактний пакет, `tools/pack.mjs`) | 2.6.0, 033b4aa | MIT |
| `motion-react` | https://github.com/motiondivision/ai-kit (`skills/animate`) | 293de53 | MIT |

Автоматичні хуки Impeccable і Taste Skill не ввімкнено: інакше вони запускалися б після кожної правки. Impeccable під час першого виклику завантажує свою програму з релізів GitHub і звіряє контрольну суму.
