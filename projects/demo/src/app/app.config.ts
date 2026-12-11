import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideJsonSchemaForm } from '@dashjoin/json-schema-form';

export const appConfig: ApplicationConfig = {
  providers: [provideBrowserGlobalErrorListeners(), provideJsonSchemaForm()],
};
