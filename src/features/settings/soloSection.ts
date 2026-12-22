import { createContext } from 'react';

/**
 * Set by a settings sub-page for a group that its own h1 already names (the only group, or the
 * first one): the group's h2 stays for screen readers only.
 */
export const SoloSectionContext = createContext(false);
