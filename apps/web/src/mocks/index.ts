/**
 * Mock API for the frontend-first phase (ADR-0003). Only src/shared/api may import this folder,
 * and only through a dynamic import in mock mode. Owner from F2: api-engineer.
 */
export { startMockApi } from './browser';
