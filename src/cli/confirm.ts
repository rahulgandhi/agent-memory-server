import { loadConfig } from '../config/index.js';
import { createServiceFromConfig } from './serviceFactory.js';
import { formatMemory } from './format.js';

export async function handleConfirm(id: string): Promise<void> {
  const config = loadConfig();
  const { service, cleanup } = createServiceFromConfig(config);

  try {
    const memory = await service.confirm(id);
    console.log('Confirmed:');
    console.log(formatMemory(memory));
  } finally {
    cleanup();
  }
}
