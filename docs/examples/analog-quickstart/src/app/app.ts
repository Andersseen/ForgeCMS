import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  // No styles here: they would also apply around the admin, which uses the whole window.
  template: `<router-outlet />`
})
export class App {}
