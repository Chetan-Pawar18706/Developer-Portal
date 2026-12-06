import { ComponentFixture, TestBed } from '@angular/core/testing';
import { readFileSync } from 'node:fs';
import { signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import { ThemeService } from '../../../core/services/theme.service';
import { AuthLayoutComponent } from './auth-layout.component';

describe('AuthLayoutComponent', () => {
  let fixture: ComponentFixture<AuthLayoutComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AuthLayoutComponent],
      providers: [
        provideRouter([]),
        {
          provide: ThemeService,
          useValue: { dark: signal(false), toggle: () => undefined },
        },
      ],
    }).compileComponents();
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
    const css = readFileSync(
      `${process.cwd()}/src/app/shared/components/auth-layout/auth-layout.component.scss`,
      'utf8',
    );

    expect(css).toContain('@media (prefers-reduced-motion: reduce)');
    expect(css).toContain('animation: none');
  });
});
