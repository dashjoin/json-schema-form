import { Component, signal, viewChild } from '@angular/core';
import { JsonPipe } from '@angular/common';
import { MatButton } from '@angular/material/button';
import { JsonSchemaForm, type JsonSchema, type UiSchema } from '@dashjoin/json-schema-form';

/**
 * A json-schema-form 2 example. Edit the schema below and the form updates.
 *
 * Examples and playground: https://dashjoin.github.io/
 * Documentation: https://github.com/dashjoin/json-schema-form
 */
@Component({
  selector: 'app-root',
  imports: [JsonSchemaForm, JsonPipe, MatButton],
  template: `
    <main>
      <h1>json-schema-form</h1>
      <jsf-form [schema]="schema" [uiSchema]="uiSchema" [(value)]="value" (validChange)="valid.set($event)" />
      <p>
        <button matButton="filled" type="button" (click)="save()">Save</button>
        {{ valid() ? 'valid' : 'invalid' }}
      </p>
      <pre>{{ value() | json }}</pre>
    </main>
  `,
})
export class App {
  schema: JsonSchema = {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    title: 'People',
    type: 'array',
    items: {
      type: 'object',
      required: ['name'],
      properties: {
        name: { type: 'string', title: 'Name', description: 'Please enter your name' },
        bday: { type: 'string', format: 'date', title: 'Birthday' },
        hobbies: { type: 'array', title: 'Hobbies', items: { type: 'string' } },
      },
    },
  };

  /** UI hints, keyed by instance location; `*` matches any array index. */
  uiSchema: UiSchema = {
    '/*': { layout: 'grid' },
    '/*/name': { span: { base: 12, md: 6 } },
    '/*/bday': { span: { base: 12, md: 6 } },
    '/*/hobbies': { widget: 'chips' },
  };

  value = signal<unknown>([{ name: 'Joe', bday: '2018-09-09', hobbies: ['swimming', 'reading'] }]);
  valid = signal(false);
  form = viewChild.required(JsonSchemaForm);

  save(): void {
    if (this.form().submit()) alert(JSON.stringify(this.value(), null, 2));
  }
}
