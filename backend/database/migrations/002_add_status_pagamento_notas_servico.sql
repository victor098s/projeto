ALTER TABLE notas_servico
  ADD COLUMN IF NOT EXISTS status_pagamento TEXT NOT NULL DEFAULT 'A pagar'
  CHECK (status_pagamento IN ('Pago', 'A pagar'));
