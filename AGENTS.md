# AGENTS.md — SR-CAMPO PWA v2 (SAMUEL REIS — Geomensura & Topografia)

## Regras Obrigatórias do Projeto
1. **Modularidade Estrita**: Mantenha cada módulo em `src/` pequeno e coeso (**<= 220 linhas**). Extraia helpers dedicados sempre que necessário.
2. **Segurança**: Nunca exponha chaves de API ou segredos no frontend. Centralize proxies em `netlify/functions/geo-bridge.mjs`. Nunca use `innerHTML` com dados do usuário sem escape/DOM APIs seguras.
3. **Arquitetura Offline-First (Vite + TypeScript + Workbox + Leaflet)**:
   - `public/assets/` (logos SVG, ícones PWA)
   - `public/fontes_obrigatorias/` (fontes `.woff2` locais opcionais)
   - `src/types/` (contratos TypeScript estritos)
   - `src/geo/` (matemática geodésica SIRGAS 2000, importadores, exportadores DXF/KML/CSV/ZIP/A4)
   - `src/storage/` (IndexedDB `sr-campo-v3` com stores isolados e migração v2→v3)
   - `src/field/` (média GNSS, carimbo de câmera, bússola/Wake Lock, downloader offline)
   - `src/map/` (Leaflet `EarthViewer`, camadas, medição rápida e locação)
   - `src/ui/` e `src/styles/` (diálogos `<dialog>`, popovers nativos, tema Dark Glass / Modo Sol Forte)
   - `tests/` (testes unitários Vitest)
   - `netlify/functions/` (funções serverless Netlify)
4. **Browser Support Policy**: Alvo principal iOS 17+ Safari PWA, Android Chrome recente e Desktop; permitir recursos Baseline Newly Available com fallback leve (<= 20 linhas, sem polyfills pesados).

## Responsável Técnico
- **Empresa**: SAMUEL REIS — Geomensura & Topografia
- **Profissional**: Samuel Clemente Alves dos Reis | CFT 09848242600 | INCRA/SIGEF: OMOM
- **Contato**: WhatsApp (34) 9 9102-4033 | contato@samuelreisagrimensura.com.br
- **Atuação**: Uberaba/MG e Triângulo Mineiro
