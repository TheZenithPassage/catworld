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
  exit: { title: string; message: string; help: string };
  capacity: { title: string; message: string };
  error: { title: string; message: string };
  actions: { resume: string; restart: string; leave: string; stay: string; retry: string };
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
      message: 'Estamos preparando tu calendario de práctica.',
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
    exit: {
      title: '¿Querés salir de la guía?',
      message:
        'Se van a descartar los datos de ejemplo y el avance de este recorrido. Vas a volver a trabajar con los datos de tu guardería.',
      help: 'Podés empezar otro recorrido desde el menú de Ayuda.',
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
      message: 'We’re getting your practice calendar ready.',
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
    exit: {
      title: 'Leave the walkthrough?',
      message:
        'The sample data and your progress in this walkthrough will be discarded. You’ll go back to working with your boarding records.',
      help: 'You can start another walkthrough from the Help menu.',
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
      retry: 'Try again',
    },
  },
};
