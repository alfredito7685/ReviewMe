// Panel: copiar link, mostrar sucursales solo para restaurante y vista previa de imágenes
(() => {
  document.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-copiar]');
    if (!b) return;
    const input = document.getElementById(b.dataset.copiar);
    try {
      await navigator.clipboard.writeText(input.value);
    } catch {
      input.select();
      document.execCommand('copy');
    }
    const antes = b.textContent;
    b.textContent = '¡Copiado!';
    setTimeout(() => (b.textContent = antes), 1600);
  });

  const sucursales = document.querySelector('[data-si-tipo]');
  if (sucursales) {
    const revisar = () => {
      sucursales.hidden = !document.querySelector('input[name=tipo_encuesta][value=restaurante]').checked;
    };
    document.querySelectorAll('input[name=tipo_encuesta]').forEach((i) => i.addEventListener('change', revisar));
    revisar();
  }

  document.querySelectorAll('.subida input[type=file]').forEach((input) =>
    input.addEventListener('change', () => {
      const f = input.files[0];
      if (!f) return;
      const caja = input.closest('.subida');
      let img = caja.querySelector('img');
      if (!img) {
        img = document.createElement('img');
        caja.querySelector('.flecha')?.replaceWith(img);
      }
      img.src = URL.createObjectURL(f);
      caja.querySelector('small').textContent = f.name;
    })
  );
})();
