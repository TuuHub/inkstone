// By night or by day. Colours say both with `light-dark()`, as the app's own do; what is
// not a colour asks here.

import { createContext, useContext } from 'react';

export const Night = createContext(true);
export const useNight = () => useContext(Night);
