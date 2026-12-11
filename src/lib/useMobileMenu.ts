import { useEffect, useRef, useState } from 'react'

export function useMobileMenu() {
  const [menuOpen, setMenuOpen] = useState(false)
  const headerRef = useRef<HTMLElement>(null)

  useEffect(() => {
    if (!menuOpen) return

    function closeOutside(event: PointerEvent) {
      if (!(event.target instanceof Node)) return
      const menu = headerRef.current?.querySelector('nav')
      const toggle = headerRef.current?.querySelector('.mobile-menu-toggle')
      if (!menu?.contains(event.target) && !toggle?.contains(event.target)) setMenuOpen(false)
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setMenuOpen(false)
        headerRef.current?.querySelector<HTMLButtonElement>('.mobile-menu-toggle')?.focus()
      }
    }
    document.addEventListener('pointerdown', closeOutside)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOutside)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [menuOpen])

  return { headerRef, menuOpen, setMenuOpen }
}
