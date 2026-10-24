import assert from 'node:assert/strict';
import test from 'node:test';
import { imageFormFields, nullableInput } from '../src/utils/villageForm';
test('图片字段为NULL或异常相册时后台仍能载入编辑，不补造图片', () => {
  assert.deepEqual(imageFormFields(null, null), { cover: '', gallery: [] });
  assert.equal(imageFormFields(null, null).gallery.join('\n'), '');
  assert.deepEqual(imageFormFields('', {}), { cover: '', gallery: [] });
  assert.deepEqual(
    imageFormFields(' /static/images/known.jpg ', [null, '', ' https://example.com/photo.jpg ']),
    {
      cover: '/static/images/known.jpg',
      gallery: ['https://example.com/photo.jpg'],
    },
  );
});
test('表单留空或清除数字均转换成null，不使用零占位', () => {
  for (const value of [null, '', '  ']) assert.equal(nullableInput(value), null);
  assert.equal(nullableInput(0), 0);
  assert.equal(nullableInput('12.3'), 12.3);
  assert.throws(() => nullableInput('待核实'));
  assert.throws(() => nullableInput(NaN));
});
