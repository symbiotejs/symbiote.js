import Symbiote, { html } from '../../../core/Symbiote.js';

export const DATA = 'Use {{secret}}';

class TokenData extends Symbiote {
  isoMode = true;
  init$ = {
    text: DATA,
    rich: `<u>${DATA}</u>`,
    secret: 'S3',
  };
}
TokenData.template = html`
  <b ${{textContent: 'text'}}></b>
  <i>{{text}}</i>
  <div ${{innerHTML: 'rich'}}></div>
  <s>{{secret}}</s>
`;
TokenData.reg('token-data');

class TokenShadow extends Symbiote {
  isoMode = true;
  renderShadow = true;
  init$ = {
    text: DATA,
    secret: 'S3',
  };
}
TokenShadow.template = html`{{text}}<slot></slot>`;
TokenShadow.reg('token-shadow');
