const language = document.querySelector('.lang')
const menu = document.querySelector('aside nav')
const links = [...menu.querySelectorAll('a')]
const sections = links.map(link => document.getElementById(link.hash.slice(1)))
const isEnglish = document.documentElement.lang === 'en'

function syncAnchor() {
  language.hash = location.hash
}

function markSection() {
  const offset = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) + 36
  const atBottom = window.scrollY + innerHeight >= document.documentElement.scrollHeight - 2
  const index = atBottom ? links.length - 1 : Math.max(0,
    sections.findLastIndex(section => section.getBoundingClientRect().top <= offset))
  if (links[index].hasAttribute('aria-current')) return
  for (const link of links) link.removeAttribute('aria-current')
  const active = links[index]
  active.setAttribute('aria-current', 'location')
  if (menu.scrollWidth > menu.clientWidth) {
    menu.scrollLeft = active.offsetLeft - (menu.clientWidth - active.offsetWidth) / 2
  }
}

syncAnchor()
markSection()
addEventListener('hashchange', syncAnchor)
addEventListener('resize', markSection)
addEventListener('scroll', markSection, { passive: true })

for (const snippet of document.querySelectorAll('.snippet')) {
  const code = snippet.querySelector('code')
  const button = document.createElement('button')
  const label = isEnglish ? 'Copy' : '复制'
  button.textContent = label
  button.setAttribute('aria-live', 'polite')
  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(code.textContent)
      button.textContent = isEnglish ? 'Copied' : '已复制'
    } catch {
      const range = document.createRange()
      range.selectNodeContents(code)
      const selection = window.getSelection()
      selection.removeAllRanges()
      selection.addRange(range)
      button.textContent = isEnglish ? 'Selected for copying' : '已选中，请手动复制'
    }
    setTimeout(() => { button.textContent = label }, 1800)
  })
  snippet.querySelector('div').append(button)
}
