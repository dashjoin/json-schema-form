import { bootstrapApplication } from '@angular/platform-browser';
import { provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideJsonSchemaForm } from '@dashjoin/json-schema-form';
import { withMaterial } from '@dashjoin/json-schema-form-material';
import { App } from './app/app';

bootstrapApplication(App, {
  providers: [provideBrowserGlobalErrorListeners(), provideJsonSchemaForm(withMaterial())],
}).catch((err) => console.error(err));
