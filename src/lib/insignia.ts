/**
 * Prepara o SVG de uma conquista para o pop-up animado: embrulha o desenho em `<g class="miolo">` (que salta e pulsa)
 * e põe um reflexo que atravessa a insígnia por dentro. Conta com o formato dos ícones: o desenho todo fica num
 * único `<g clip-path>`, que é o último grupo a fechar.
 */
export function insigniaAnimada(svg: string) {
  const reflexo = '<g transform="skewX(-20)"><rect class="reflexo" x="-40" width="16" height="64" fill="#fff" opacity=".28"/></g>'
  return svg.replace(/<g clip-path="[^"]*">/, '$&<g class="miolo">').replace(/<\/g>(?![\s\S]*<\/g>)/, `</g>${reflexo}</g>`)
}
