// Export the handler only: workerd rejects other named exports from the entry module.
import { scrape } from "./scraper.ts";

export default {
  async scheduled(controller, env) {
    await scrape(env.FLAGS, controller.scheduledTime);
  },
} satisfies ExportedHandler<Env>;
