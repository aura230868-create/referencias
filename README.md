# Referências

App web instalável (PWA) de referências visuais, inspirado no PureRef, feito para celular e tablet com caneta. Funciona 100% offline: quadros e imagens ficam guardados só no aparelho (IndexedDB).

## Recursos

- Quadros organizados por categoria, com miniatura e contagem de imagens
- Canvas infinito: pinça para zoom, dois dedos para mover, roda do mouse, modo mão
- Importar várias imagens da galeria, colar (Ctrl+V ou botão) e arrastar arquivos
- Redimensionar, girar, cortar (sem perda), espelhar, ordem, travar
- Preto e branco (quadro todo ou por imagem), conta-gotas com HEX, modo foco
- Backup de cada quadro em ZIP, para levar entre aparelhos

## Desenvolvimento

```bash
npm install
npm run dev      # servidor local
npm run build    # versão de produção em dist/
```

A publicação no GitHub Pages é automática a cada envio para a branch `main`.
