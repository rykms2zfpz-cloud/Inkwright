import type { Bridge } from './api';
import 'react';

declare global {
  interface Window { inkwright: Bridge }
}

// our own CSS variables, as in style={{ '--w': '40%' }}
declare module 'react' {
  interface CSSProperties { [name: `--${string}`]: string | number | undefined }
}
