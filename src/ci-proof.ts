import { useState } from 'react'
export function useProof(on: boolean) { if (on) useState(0); return on } // deliberate lint error
