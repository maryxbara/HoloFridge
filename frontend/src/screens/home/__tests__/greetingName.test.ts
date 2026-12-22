import { greetingName } from '../greetingName';

describe('greetingName', () => {
  it('real names give their first word, as written', () => {
    expect(greetingName({ fullName: 'Mariia Baranauskas' }, 'Friend')).toBe('Mariia');
    expect(greetingName({ fullName: 'Anne-Marie Dupont' }, 'Friend')).toBe('Anne-Marie');
    expect(greetingName({ fullName: '  Олена  ' }, 'Friend')).toBe('Олена');
  });

  it('handles give their first readable part, capitalised when all lower case', () => {
    expect(greetingName({ fullName: 'qa-scrolltop-20261012' }, 'Friend')).toBe('Qa');
    expect(greetingName({ email: 'mariia.baranauskas@example.com' }, 'Friend')).toBe('Mariia');
    expect(greetingName({ email: 'qa-scrolltop-2026-10-12@test.dev' }, 'Friend')).toBe('Qa');
    expect(greetingName({ username: 'john_doe_42' }, 'Friend')).toBe('John');
    expect(greetingName({ email: 'JDoe99@x.io' }, 'Friend')).toBe('JDoe');
  });

  it('nothing readable → the fallback', () => {
    expect(greetingName({ email: '12345@x.io' }, 'Friend')).toBe('Friend');
    expect(greetingName({}, 'Friend')).toBe('Friend');
  });
});
