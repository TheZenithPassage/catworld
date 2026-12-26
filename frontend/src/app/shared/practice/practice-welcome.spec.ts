import { ComponentFixture, TestBed } from '@angular/core/testing';
import { vi } from 'vitest';

import { RuntimeConfigService } from '../../core/config/runtime-config.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { practiceMotion } from './practice-motion';
import { PracticeWelcome, type WelcomeMode } from './practice-welcome';

describe('PracticeWelcome', () => {
  let fixture: ComponentFixture<PracticeWelcome>;
  let dialog: HTMLDialogElement;
  const prototype = HTMLDialogElement.prototype;
  const nativeDialog = typeof prototype.showModal === 'function';

  beforeAll(() => {
    // jsdom does not implement the modal dialog lifecycle.
    if (!nativeDialog) {
      Object.defineProperties(prototype, {
        showModal: {
          configurable: true,
          value: function (this: HTMLDialogElement) {
            this.open = true;
          },
        },
        close: {
          configurable: true,
          value: function (this: HTMLDialogElement) {
            this.open = false;
          },
        },
      });
    }
  });

  afterAll(() => {
    if (!nativeDialog) {
      Reflect.deleteProperty(prototype, 'showModal');
      Reflect.deleteProperty(prototype, 'close');
    }
  });

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [PracticeWelcome] }).compileComponents();
    TestBed.inject(I18nService).language.set('es');
    fixture = TestBed.createComponent(PracticeWelcome);
  });

  afterEach(() => {
    fixture.destroy();
    TestBed.resetTestingModule();
    vi.useRealTimers();
    localStorage.removeItem('catworld.language');
  });

  function show(mode: WelcomeMode): void {
    fixture.componentRef.setInput('mode', mode);
    fixture.detectChanges();
    dialog = (fixture.nativeElement as HTMLElement).querySelector('dialog')!;
  }

  function press(label: string): void {
    const button = Array.from(dialog.querySelectorAll('button')).find(
      (candidate) => candidate.textContent?.trim() === label,
    );
    expect(button).toBeDefined();
    button!.click();
  }

  it('presents the story and asks permission before starting or declining', () => {
    const component = fixture.componentInstance;
    const begin = vi.fn();
    const decline = vi.fn();
    component.begin.subscribe(begin);
    component.decline.subscribe(decline);
    show('welcome');

    expect(dialog.open).toBe(true);
    expect(dialog.querySelector('h1')?.textContent?.trim()).toBe(
      'Te damos la bienvenida a CatWorld',
    );
    expect(dialog.querySelector('h2')?.textContent?.trim()).toBe('¿Cómo querés empezar?');
    expect(dialog.textContent).toContain('datos de ejemplo');
    expect(dialog.textContent).toContain('datos reales');
    expect(dialog.textContent).toContain('más adelante desde Ayuda');
    expect(begin).not.toHaveBeenCalled();

    const cancel = new Event('cancel', { cancelable: true });
    dialog.dispatchEvent(cancel);
    dialog.click();
    expect(cancel.defaultPrevented).toBe(true);
    expect(decline).not.toHaveBeenCalled();

    press('Iniciar tutorial');
    press('Entrar a mi guardería');
    expect(begin).toHaveBeenCalledOnce();
    expect(decline).toHaveBeenCalledOnce();
  });

  it.each([
    [
      'es',
      'datos compartidos de la demostración',
      'datos reales',
      'Explorar la demo compartida',
      'Entrar a mi guardería',
    ],
    ['en', 'shared demo data', 'real data', 'Explore the shared demo', 'Go to my cattery'],
  ] as const)(
    'describes the actual workspace in %s without changing the story',
    (language, shared, real, demoDecline, privateDecline) => {
      TestBed.inject(I18nService).language.set(language);
      show('welcome');
      const story = dialog.querySelector('.welcome-story')!.textContent;
      const decline = vi.fn();
      fixture.componentInstance.decline.subscribe(decline);
      const actionLabel = () =>
        dialog.querySelector('[aria-describedby="practice-work-data"]')?.textContent?.trim();
      expect(actionLabel()).toBe(privateDecline);
      expect(dialog.textContent).toContain(real);
      expect(dialog.textContent).not.toContain(shared);

      TestBed.inject(RuntimeConfigService).demoMode.set(true);
      fixture.detectChanges();

      expect(dialog.querySelector('.welcome-story')!.textContent).toBe(story);
      expect(dialog.textContent).toContain(shared);
      expect(dialog.textContent).not.toContain(real);
      expect(actionLabel()).toBe(demoDecline);
      press(demoDecline);
      expect(decline).toHaveBeenCalledOnce();
    },
  );

  it.each(['resume', 'expired'] as const)('offers all recovery choices in %s mode', (mode) => {
    TestBed.inject(I18nService).language.set('en');
    const component = fixture.componentInstance;
    const resume = vi.fn();
    const restart = vi.fn();
    const leave = vi.fn();
    component.resume.subscribe(resume);
    component.restart.subscribe(restart);
    component.leave.subscribe(leave);
    show(mode);

    press('Continue tutorial');
    press('Start again');
    press('Leave practice');
    expect(resume).toHaveBeenCalledOnce();
    expect(restart).toHaveBeenCalledOnce();
    expect(leave).toHaveBeenCalledOnce();
  });

  it('explains how to resume before requesting an explicit choice to stay or leave', () => {
    const component = fixture.componentInstance;
    const stay = vi.fn();
    const leave = vi.fn();
    component.stay.subscribe(stay);
    component.leave.subscribe(leave);
    show('exit');

    expect(dialog.querySelector('#practice-welcome-help')?.textContent).toContain('Ayuda');
    press('Seguir practicando');
    press('Guardar y salir');
    expect(stay).toHaveBeenCalledOnce();
    expect(leave).toHaveBeenCalledOnce();
  });

  it.each([
    [
      'es',
      'Vas a volver a los datos compartidos de la demo.',
      'Vas a volver a trabajar con los datos de tu guardería.',
      'Volver a la demo',
      'Volver a mi trabajo',
    ],
    [
      'en',
      'You’ll return to the shared demo data.',
      'You’ll go back to working with your boarding records.',
      'Return to the demo',
      'Return to work',
    ],
  ] as const)(
    'describes the return destination in %s for the demo and the private workspace',
    (language, demoMessage, privateMessage, demoReturn, privateReturn) => {
      TestBed.inject(I18nService).language.set(language);
      const runtime = TestBed.inject(RuntimeConfigService);
      const message = () => dialog.querySelector('#practice-welcome-message')?.textContent?.trim();

      show('exit');
      expect(message()).toBe(privateMessage);
      runtime.demoMode.set(true);
      fixture.detectChanges();
      expect(message()).toBe(demoMessage);

      const leave = vi.fn();
      fixture.componentInstance.leave.subscribe(leave);
      show('section');
      press(demoReturn);
      runtime.demoMode.set(false);
      fixture.detectChanges();
      press(privateReturn);
      expect(leave).toHaveBeenCalledTimes(2);
    },
  );

  it.each(['capacity', 'error'] as const)('offers retry and independent use in %s mode', (mode) => {
    const component = fixture.componentInstance;
    const retry = vi.fn();
    const decline = vi.fn();
    component.retry.subscribe(retry);
    component.decline.subscribe(decline);
    show(mode);

    press('Volver a intentar');
    press('Continuar por mi cuenta');
    expect(retry).toHaveBeenCalledOnce();
    expect(decline).toHaveBeenCalledOnce();
  });

  it('shows waiting copy only while a preparation takes time', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    show('preparing');
    const waitingCopy = () => dialog.querySelector('[role="status"]')?.textContent?.trim();
    expect(waitingCopy()).toBe('');

    vi.advanceTimersByTime(practiceMotion.logo);
    fixture.detectChanges();
    expect(waitingCopy()).toBe('');
    vi.advanceTimersByTime(600);
    fixture.detectChanges();
    expect(waitingCopy()).toBe('Estamos preparando los datos de práctica.');

    show('error');
    show('preparing');
    expect(waitingCopy()).toBe('');
  });
});
