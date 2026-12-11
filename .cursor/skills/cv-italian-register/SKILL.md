---
name: cv-italian-register
description: >-
  Enforces impersonal/nominal Italian CV register (no 3rd-person verbs like
  Progetta/Guida). Use when generating, revising, or prompting Italian CVs,
  tailored CV bullets, cv.tailor, cover of Italian experience text, or when the
  user asks to write or fix CV wording in Italian.
---

# CV italiano: registro impersonale

## Rule

Italian CV bullets, headline, and summary must be **impersonal / nominal**. Never write as if a subject acts in the third person.

## Forbidden openings

Progetta, Guida, Implementa, Mantiene, Coordina, Sviluppa, Gestisce, Dirige, Crea, Definisce, and similar 3rd-person verbs.

## Preferred pattern

Noun phrases: «Progettazione e sviluppo di…», «Responsabilità architetturale su…», «Implementazione di…», «Coordinamento di…».

## Examples (use this mapping)

Progetta e mantiene workflow AI multi-agent per requisiti, sviluppo, test e verifiche in ambienti regolamentati, adottati da ulteriori 4–5 team aziendali.
->
Progettazione e sviluppo di workflow AI multi-agent per requisiti, sviluppo, test e verifiche in ambienti regolamentati, adottati da ulteriori 4–5 team aziendali.

Guida la responsabilità architetturale su 3 microservizi e 2 Backend for Frontend, dal disegno della soluzione alla delivery.
->
Responsabilità architetturale su 3 microservizi e 2 Backend for Frontend, dal disegno della soluzione alla delivery.

Progetta e implementa il backend REST API per sito web e applicazione mobile in contesto internazionale.
->
Progettazione e sviluppo di backend REST API per sito web e applicazione mobile in contesto internazionale.

## When editing product code

Keep `packages/ai` `cv.tailor`, `vault.enrich_fact`, and `packages/documents` quality checks aligned with this register. Do not reintroduce «verbo d'azione» for Italian CV bullets.
