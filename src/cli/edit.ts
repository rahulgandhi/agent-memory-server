import { loadConfig } from '../config/index.js';
import { createServiceFromConfig } from './serviceFactory.js';
import { formatMemory } from './format.js';

export async function handleEdit(id: string, content: string): Promise<void> {
  const config = loadConfig();
  const { service, cleanup } = createServiceFromConfig(config);

  try {
    const memory = await service.update(id, { content });
    console.log('Updated:');
    console.log(formatMemory(memory));
  } finally {
    cleanup();
  }
}
