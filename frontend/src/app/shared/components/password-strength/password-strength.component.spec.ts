import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PasswordStrengthComponent } from './password-strength.component';

describe('PasswordStrengthComponent', () => {
  let fixture: ComponentFixture<PasswordStrengthComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [PasswordStrengthComponent] }).compileComponents();
    fixture = TestBed.createComponent(PasswordStrengthComponent);
    fixture.detectChanges();
  });

  afterEach(() => fixture.destroy());

  function setPassword(value: string): void {
    fixture.componentRef.setInput('password', value);
    fixture.detectChanges();
  }

  it('reports four segments and a text label', () => {
    const meter = (fixture.nativeElement as HTMLElement).querySelector('[role="meter"]') as HTMLElement;

    expect(meter.querySelectorAll('.segments span')).toHaveLength(4);
    expect(meter.getAttribute('aria-valuetext')).toBe('Add a password');
  });

  it('scores a long mixed password as strong', () => {
    setPassword('LongerPassw0rd!');
    const meter = (fixture.nativeElement as HTMLElement).querySelector('[role="meter"]') as HTMLElement;

    expect(meter.getAttribute('aria-valuenow')).toBe('4');
    expect(meter.getAttribute('aria-valuetext')).toBe('Strong');
    expect(meter.querySelectorAll('.segments span.active')).toHaveLength(4);
  });
});
