import { loadConfig } from '../config/index.js';
import { createServiceFromConfig } from './serviceFactory.js';

export async function handleForget(id: string): Promise<void> {
  const config = loadConfig();
  const { service, cleanup } = createServiceFromConfig(config);

  try {
    await service.forget(id);
    console.log(`Forgotten: ${id}`);
  } finally {
    cleanup();
  }
}
