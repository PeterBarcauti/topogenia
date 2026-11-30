// ruleAddress.test.tsx
// The address of a rule (4.01, 4.02): shown whole as written, never decoded, isolated left to right; a link only when it starts with the prefix of HTTPS, opened by the browser in a new tab, never by the screen.

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { i18next } from '../../shared/i18n/i18n.ts';
import { RuleAddress } from './RuleAddress.tsx';

// The architecture refuses an external host in the sources: the addresses of the tests are on the machine itself.
const ENCODED = 'https://localhost/h%C3%A9/a%2Fb?q=%20x#%41';
const PUNYCODE = 'https://localhost/xn--h-9ga/';

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the address of a rule', () => {
  it('an address is shown whole as written, percent signs and xn-- kept', () => {
    const { rerender } = render(<RuleAddress url={ENCODED} />);
    expect(screen.getByTestId('rule-address')).toHaveTextContent(ENCODED, { normalizeWhitespace: false });
    expect(screen.getByRole('link').getAttribute('href')).toBe(ENCODED);
    rerender(<RuleAddress url={PUNYCODE} />);
    expect([screen.getByTestId('rule-address').textContent, screen.getByRole('link').getAttribute('href')]).toEqual([PUNYCODE, PUNYCODE]);
  });

  it('an address is isolated left to right in a right-to-left interface', () => {
    render(<div dir="rtl"><RuleAddress url={ENCODED} /></div>);
    const isolated = screen.getByTestId('rule-address');
    expect([isolated.tagName, isolated.getAttribute('dir')]).toEqual(['BDI', 'ltr']);
    expect(isolated).toContainElement(screen.getByRole('link'));
  });

  it('an address that does not start with the prefix of HTTPS is no link', () => {
    for (const url of ['http://localhost/regles', 'HTTPS://localhost/regles', 'javascript:alert(1)', ' https://localhost/regles']) {
      const { unmount } = render(<RuleAddress url={url} />);
      expect([screen.queryByRole('link'), screen.getByTestId('rule-address').textContent]).toEqual([null, url]);
      unmount();
    }
  });

  it('the link opens in a new tab with noopener noreferrer and nothing is opened by the screen', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    render(<RuleAddress url={ENCODED} />);
    const link = screen.getByRole('link', { name: ENCODED });
    expect([link.getAttribute('target'), link.getAttribute('rel')]).toEqual(['_blank', 'noopener noreferrer']);
    // The label beside it is no gesture: a click on it opens nothing.
    await userEvent.click(screen.getByText('Adresse'));
    expect(open).not.toHaveBeenCalled();
  });
});
