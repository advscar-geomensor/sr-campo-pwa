# Fontes Locais Opcionais (`fontes_obrigatorias/`)

O arquivo `css/fonts.css` carrega automaticamente as fontes locais abaixo (se presentes) antes de recorrer ao cache do Google Fonts:

- `Montserrat-Bold.woff2` (`font-weight: 700`)
- `Montserrat-SemiBold.woff2` (`font-weight: 600`)
- `Inter-Regular.woff2` (`font-weight: 400`)
- `Inter-Medium.woff2` (`font-weight: 500`)
- `JetBrainsMono-Regular.woff2` (`font-weight: 400`)
- `JetBrainsMono-Medium.woff2` (`font-weight: 500`)

Caso esta pasta permaneça sem os binários `.woff2`, o PWA funciona normalmente usando o cache offline do Service Worker para o Google Fonts.
