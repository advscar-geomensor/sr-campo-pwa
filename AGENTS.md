# AGENTS.md — SR-CAMPO PWA (SAMUEL REIS — Geomensura & Topografia)

## Regras Obrigatórias do Projeto
1. **Economia de Tokens**: Nunca imprima arquivos inteiros, dumps JSON/HTML/CSS ou logs extensos no chat.
2. **Modularidade Estrita**: Mantenha cada arquivo modular e pequeno (**<= 220 linhas**). Se um módulo crescer além disso, extraia helpers dedicados.
3. **Segurança**: Nunca exponha chaves de API, tokens ou segredos no frontend. Centralize configurações sensíveis e proxies em `netlify/functions/geo-bridge.mjs`.
4. **Arquitetura Zero-Build**: HTML5 + CSS + ES Modules nativos (offline-first PWA), preservando a estrutura:
   - `assets/` (logos SVG, ícones PWA)
   - `css/` (folhas de estilo modulares)
   - `js/` (módulos ES6)
   - `fontes_obrigatorias/` (fontes locais `.woff2` opcionais com fallback CDN)
   - `netlify/functions/` (funções serverless Netlify)
5. **Relato Final**: Ao concluir alterações, informe apenas a lista de arquivos criados/alterados e um resumo curto (até 4 linhas).

## Responsável Técnico
- **Empresa**: SAMUEL REIS — Geomensura & Topografia
- **Profissional**: Samuel Clemente Alves dos Reis | CFT 09848242600 | INCRA/SIGEF: OMOM
- **Contato**: WhatsApp (34) 9 9102-4033 | contato@samuelreisagrimensura.com.br
- **Atuação**: Uberaba/MG e Triângulo Mineiro
