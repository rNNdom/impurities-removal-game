/** The player asked their system for less movement on screen. */
export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
