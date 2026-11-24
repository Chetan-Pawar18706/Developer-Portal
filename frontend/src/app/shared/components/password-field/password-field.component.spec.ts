import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { PasswordFieldComponent } from './password-field.component';

@Component({
  standalone: true,
  imports: [ReactiveFormsModule, PasswordFieldComponent],
  template: `<app-password-field [formControl]="control" label="Password" error="Too short" />`,
})
class HostComponent {
  readonly control = new FormControl('');
}

describe('PasswordFieldComponent', () => {
  let fixture: ComponentFixture<HostComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [HostComponent] }).compileComponents();
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
  });

  afterEach(() => fixture.destroy());

  it('toggles between password and text without losing the value', () => {
    const host = fixture.nativeElement as HTMLElement;
    const input = host.querySelector('input') as HTMLInputElement;
    const toggle = host.querySelector('button') as HTMLButtonElement;

    expect(input.type).toBe('password');
    expect(toggle.getAttribute('aria-label')).toBe('Show password');

    toggle.click();
    fixture.detectChanges();
    expect(input.type).toBe('text');
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    expect(toggle.getAttribute('aria-label')).toBe('Hide password');
  });

  it('exposes errors through aria-describedby and writes control values', () => {
    const host = fixture.nativeElement as HTMLElement;
    const input = host.querySelector('input') as HTMLInputElement;
    const error = host.querySelector('.field-error') as HTMLElement;

    expect(error.textContent).toContain('Too short');
    expect(input.getAttribute('aria-describedby')).toBe(error.id);

    input.value = 'Secret123';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    expect(fixture.componentInstance.control.value).toBe('Secret123');
  });
});
