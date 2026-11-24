import { ComponentFixture, TestBed } from '@angular/core/testing';
import { readFileSync } from 'node:fs';
import { AuthLayoutComponent } from './auth-layout.component';

describe('AuthLayoutComponent', () => {
  let fixture: ComponentFixture<AuthLayoutComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [AuthLayoutComponent] }).compileComponents();
    fixture = TestBed.createComponent(AuthLayoutComponent);
    fixture.detectChanges();
  });

  afterEach(() => fixture.destroy());

  it('renders the brand headline and a theme toggle', () => {
    fixture.componentRef.setInput('headline', 'Start your next project.');
    fixture.componentRef.setInput('subtext', 'Create a workspace in minutes.');
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).toContain('Start your next project.');
    expect(element.querySelector('.theme-toggle')).toBeTruthy();
    expect(element.querySelector('app-logo')).toBeTruthy();
  });

  it('disables the looping showcase animation for reduced motion', () => {
    const css = readFileSync(new URL('./auth-layout.component.scss', import.meta.url), 'utf8');

    expect(css).toContain('@media (prefers-reduced-motion: reduce)');
    expect(css).toContain('animation: none');
  });
});
