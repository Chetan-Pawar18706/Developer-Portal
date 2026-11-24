import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { LogoComponent } from './logo.component';

@Component({
  standalone: true,
  imports: [LogoComponent],
  template: `
    <app-logo variant="mark" size="sm" />
    <app-logo variant="mark" size="md" />
    <app-logo variant="full" size="lg" />
    <app-logo variant="mono" />
  `,
})
class HostComponent {}

describe('LogoComponent', () => {
  let fixture: ComponentFixture<HostComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [HostComponent] }).compileComponents();
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
  });

  afterEach(() => fixture.destroy());

  it('exposes an accessible image for every variant', () => {
    const logos = (fixture.nativeElement as HTMLElement).querySelectorAll('app-logo');

    expect(logos).toHaveLength(4);
    for (const logo of logos) {
      expect(logo.getAttribute('role')).toBe('img');
      expect(logo.getAttribute('aria-label')).toBe('DevPortal');
      expect(logo.querySelector('svg')).toBeTruthy();
    }
  });

  it('maps the size input to the single-source CSS variables', () => {
    const element = fixture.nativeElement as HTMLElement;
    const logos = element.querySelectorAll('app-logo');

    expect(logos[0]?.classList.contains('size-sm')).toBeTrue();
    expect(logos[1]?.classList.contains('size-md')).toBeTrue();
    expect(logos[2]?.classList.contains('size-lg')).toBeTrue();
    expect(logos[3]?.classList.contains('size-md')).toBeTrue();
  });

  it('uses unique gradient ids so multiple logos do not collide', () => {
    const gradients = (fixture.nativeElement as HTMLElement).querySelectorAll('linearGradient');
    const ids = Array.from(gradients).map((gradient) => gradient.id);

    expect(ids).toHaveLength(3);
    expect(new Set(ids).size).toBe(3);
  });

  it('renders the DevPortal wordmark and a currentColor mono mark', () => {
    const element = fixture.nativeElement as HTMLElement;
    const full = element.querySelectorAll('app-logo')[2] as HTMLElement;
    const mono = element.querySelectorAll('app-logo')[3] as HTMLElement;

    expect(full.textContent).toContain('Dev');
    expect(full.textContent).toContain('Portal');
    expect(mono.querySelector('[stroke="currentColor"]')).toBeTruthy();
    expect(mono.querySelector('linearGradient')).toBeNull();
  });
});
