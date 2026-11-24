import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import { provideRouter } from '@angular/router';
import { environment } from '../../../../environments/environment';
import { ContactComponent } from './contact.component';

const validMessage = {
  name: 'Jane Client',
  email: 'jane@example.com',
  subject: 'Website redesign enquiry',
  message: 'Hello, we would like to discuss a new website project.',
  website: '',
};

describe('ContactComponent', () => {
  let component: ContactComponent;
  let httpMock: HttpTestingController;
  let openSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ContactComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(ContactComponent);
    component = fixture.componentInstance;
    httpMock = TestBed.inject(HttpTestingController);
    openSpy = vi.spyOn(TestBed.inject(MatSnackBar), 'open');
    fixture.detectChanges();
  });

  afterEach(() => {
    httpMock.verify();
    vi.restoreAllMocks();
  });

  it('shows inline errors and does not submit an invalid form', () => {
    component.form.setValue({
      name: 'A',
      email: 'not-an-email',
      subject: 'Hi',
      message: 'Too short',
      website: '',
    });

    component.submit();

    expect(component.submitted()).toBe(true);
    expect(component.hasError('name')).toBe(true);
    expect(component.hasError('email')).toBe(true);
    expect(component.hasError('subject')).toBe(true);
    expect(component.hasError('message')).toBe(true);
    expect(component.errorFor('email')).toBe('Enter a valid email address.');
    httpMock.expectNone(`${environment.apiUrl}/contact`);
  });

  it('submits a valid message, notifies the user and resets the form', () => {
    component.form.setValue(validMessage);

    component.submit();

    const request = httpMock.expectOne(`${environment.apiUrl}/contact`);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual(validMessage);
    expect(component.loading()).toBe(true);

    request.flush({
      success: true,
      data: { message: { id: '507f1f77bcf86cd799439011' } },
      message: 'Thank you. Your message has been received.',
    });

    expect(component.loading()).toBe(false);
    expect(component.submitted()).toBe(false);
    expect(component.form.controls.name.value).toBe('');
    expect(component.form.controls.message.value).toBe('');
    expect(openSpy).toHaveBeenCalledWith(
      'Thanks! Your message has been received.',
      'Dismiss',
      expect.objectContaining({ duration: 4000 }),
    );
  });

  it('shows an error snackbar and keeps the form values when submission fails', () => {
    component.form.setValue(validMessage);

    component.submit();

    httpMock
      .expectOne(`${environment.apiUrl}/contact`)
      .flush(
        { success: false, data: null, message: 'Server error' },
        { status: 500, statusText: 'Server Error' },
      );

    expect(component.loading()).toBe(false);
    expect(component.form.controls.name.value).toBe(validMessage.name);
    expect(openSpy).toHaveBeenCalledWith(
      'Server error',
      'Dismiss',
      expect.objectContaining({ panelClass: 'app-snackbar-error' }),
    );
  });
});
