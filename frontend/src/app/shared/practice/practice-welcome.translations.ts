import type { AppLanguage } from '../../core/i18n/app-language';

interface PracticeWelcomeCopy {
  welcome: {
    title: string;
    story: readonly string[];
    invitation: string;
    introduction: string;
    exampleData: string;
    start: string;
    decline: string;
  };
  preparing: { title: string; message: string };
  resume: { title: string; message: string };
  expired: { title: string; message: string };
  exit: { title: string; message: string; help: string; unavailable: string };
  restart: { title: string; message: string };
  section: { title: string; message: string; finished: string };
  capacity: { title: string; message: string };
  error: { title: string; message: string };
  actions: {
    resume: string;
    restart: string;
    leave: string;
    stay: string;
    retry: string;
    save: string;
    back: string;
    return: string;
    next: string;
  };
}

export const PRACTICE_WELCOME_COPY: Record<AppLanguage, PracticeWelcomeCopy> = {
  es: {
    welcome: {
      title: 'Te damos la bienvenida a CatWorld',
      story: [
        'CatWorld es una aplicación pensada para acompañarte en el día a día de una guardería felina.',
        'Cuando una familia se va de vacaciones, se muda o simplemente necesita que alguien cuide a su gato durante un tiempo, la guardería se convierte en su segundo hogar.',
        'Algunos gatos se quedan apenas una noche, otros pasan varias semanas y muchos vuelven a visitarnos cada año. Cada uno tiene su propia personalidad, sus costumbres y sus necesidades.',
        'Y detrás del cuidado de cada uno de ellos hay mucho por organizar. Saber quién llega hoy, quién se queda a dormir, cuándo vienen a buscarlo, qué come, qué cuidados especiales necesita o qué acordamos con su familia son algunas de las cosas que tenemos que recordar todos los días.',
        'CatWorld reúne toda esa información en un solo lugar para que puedas organizar tu trabajo con tranquilidad y dedicar más tiempo a lo que realmente importa, cuidar de ellos.',
      ],
      invitation: '¿Es tu primera vez en CatWorld?',
      introduction:
        'Te invitamos a descubrir cómo funciona con un recorrido interactivo, paso a paso y a tu ritmo.',
      exampleData:
        'Podés practicar con tranquilidad. Todo lo que hagas durante el recorrido utilizará datos de ejemplo.',
      start: 'Comenzar el recorrido',
      decline: 'Continuar por mi cuenta',
    },
    preparing: {
      title: 'Recorrido de práctica',
      message: 'Estamos preparando los datos de práctica.',
    },
    resume: {
      title: '¿Seguimos con el recorrido?',
      message: 'Podés seguir con la actividad que te quedó pendiente.',
    },
    expired: {
      title: 'Tu sesión de práctica terminó',
      message:
        'Si retomás el recorrido, vamos a preparar de nuevo los datos de ejemplo y recuperar tu avance.',
    },
    restart: {
      title: '¿Querés volver a empezar?',
      message: 'Si empezás de nuevo, se reemplazará el avance que guardamos en esta práctica.',
    },
    section: {
      title: 'Terminaste esta práctica',
      message: 'Podés volver a lo que estabas haciendo o seguir con el resto del recorrido.',
      finished: 'Podés volver a practicar esta tarea desde Ayuda cuando quieras.',
    },
    exit: {
      title: '¿Querés dejar el recorrido por ahora?',
      message: 'Vas a volver a trabajar con los datos de tu guardería.',
      help: 'Podés retomar la actividad desde Ayuda en este navegador. Cuando vuelvas, prepararemos otra vez los datos de ejemplo.',
      unavailable:
        'Este navegador no pudo guardar tu avance. Podés retomar desde Ayuda mientras mantengas abierta esta página.',
    },
    capacity: {
      title: 'La práctica está ocupada',
      message:
        'En este momento todos los espacios de práctica están en uso. Podés volver a intentar o usar CatWorld por tu cuenta.',
    },
    error: {
      title: 'No pudimos preparar el recorrido',
      message:
        'Podés volver a intentar ahora o encontrar el recorrido más tarde en el menú de Ayuda.',
    },
    actions: {
      resume: 'Retomar el recorrido',
      restart: 'Volver a empezar',
      leave: 'Salir de la guía',
      stay: 'Seguir practicando',
      save: 'Guardar y salir',
      back: 'Volver',
      return: 'Volver a mi trabajo',
      next: 'Seguir',
      retry: 'Volver a intentar',
    },
  },
  en: {
    welcome: {
      title: 'Welcome to CatWorld',
      story: [
        'CatWorld is designed to help you with the day-to-day running of a cat boarding business.',
        'When a family goes on holiday, moves house or simply needs someone to look after their cat for a while, your boarding facility becomes their second home.',
        'Some cats stay just one night, others stay for several weeks, and many come back to see us every year. Each has their own personality, habits and needs.',
        'There’s a lot to organise behind the scenes. Who arrives today? Who’s staying the night, and when will their family pick them up? What do they eat, what special care do they need, and what have we agreed with their family? These are some of the things we need to remember every day.',
        'CatWorld brings it all together so you can organise your work with peace of mind and spend more time on what really matters, caring for the cats.',
      ],
      invitation: 'New to CatWorld?',
      introduction:
        'Discover how it works with an interactive walkthrough you can follow step by step at your own pace.',
      exampleData:
        'You can practise with peace of mind. Everything you do in the walkthrough uses sample data.',
      start: 'Start the walkthrough',
      decline: 'Continue on my own',
    },
    preparing: {
      title: 'Practice walkthrough',
      message: 'We’re getting your practice data ready.',
    },
    resume: {
      title: 'Ready to pick up where you left off?',
      message: 'You can go back to the activity you were working on.',
    },
    expired: {
      title: 'Your practice session ended',
      message:
        'If you resume the walkthrough, we’ll prepare the sample data again and restore your progress.',
    },
    restart: {
      title: 'Start again?',
      message: 'Starting over will replace your saved progress for this practice.',
    },
    section: {
      title: 'You’ve finished this practice',
      message: 'You can return to your work or carry on with the rest of the walkthrough.',
      finished: 'You can practise this task again from Help at any time.',
    },
    exit: {
      title: 'Leave the walkthrough for now?',
      message: 'You’ll go back to working with your boarding records.',
      help: 'You can resume this activity from Help in this browser. We’ll prepare the sample data again when you return.',
      unavailable:
        'This browser couldn’t save your progress. You can resume from Help while this page stays open.',
    },
    capacity: {
      title: 'Practice is busy right now',
      message:
        'All practice spaces are currently in use. You can try again or use CatWorld on your own.',
    },
    error: {
      title: 'We couldn’t prepare the walkthrough',
      message: 'You can try again now or find the walkthrough later in the Help menu.',
    },
    actions: {
      resume: 'Resume walkthrough',
      restart: 'Start again',
      leave: 'Leave walkthrough',
      stay: 'Keep practising',
      save: 'Save and leave',
      back: 'Go back',
      return: 'Return to work',
      next: 'Continue',
      retry: 'Try again',
    },
  },
};
