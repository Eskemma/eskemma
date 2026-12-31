# Documento de patrones transversales del ecosistema Eskemma — v2

**Versión:** v2 (consolidación; sustituye a la v1)
**Fecha:** 2026-12-31
**Quién lo usa:** Raúl, Claude y Code (documento interno; no es para terceros).
**Fuentes:**
- Bitácora de hallazgos candidatos v21 (`docs/patrones/`), que recoge el trabajo hasta el commit `47332f0` (docs-1b-C2).
- Catálogo consolidado de principios rectores (`docs/patrones/Principios Apps Eskemma.txt`), cuyo texto oficial se copia literalmente en 1.1.
- Datos de Code (solo lectura, verificados en `develop` = `39706f4`, 2026-12-31): propagación, versionado, exportaciones, contrato, mock fiel, componentes compartidos y apps construidas.
- Documento v1 (2026-11-15), escaneo de solo lectura Fontana ↔ F3 (2026-11-14), plan de apps del ecosistema (`Apps_ecosistema_Eskemma.xlsx`, 35 apps) y las decisiones de producto de Raúl hasta el 2026-12-31.

**Cómo está hecho este documento.** Reúne en un solo catálogo las tres capas de patrones que hasta ahora vivían separadas en la bitácora (la tabla de síntesis de la v16, los patrones 1 a 21 de la v19 y la v20, y los patrones 22 a 34 de la v21) y les da una **clave única** (por ejemplo `INT-27`). Todas las claves y abreviaturas que se usan aquí están explicadas en los **Anexos D, E, F y G**; si una sigla no se entiende, se busca ahí.

---

## 0. Cómo usar este documento

- **Antes de todo:** leer la sección 1 (principios oficiales y reglas de producto). Este documento no sustituye al catálogo de principios; lo cita.
- **Para construir una app o un componente nuevo:** leer la sección 1, la 6 (contrato de integración con las fases de Moddulo y regla de exportaciones), la 7 (checklist), la 9 (componentes que ya se pueden reutilizar) y los patrones de la sección 3 que apliquen a su arquetipo (Anexo A).
- **Para cambiar algo que ya existe:** buscar el patrón en la sección 3 y la regla de propagación en la sección 4.
- **Cada sección declara su madurez:** *sólido* (sale de código construido, probado y verificado), *propuesto* (diseño razonado, sin construir) o *por validar* (hipótesis que falta contrastar con el código o con la persona).
- **Qué no es:** no sustituye la bitácora, que guarda la evidencia y la historia de cada hallazgo. Este documento extrae la regla y dice qué hacer; la bitácora dice por qué.
- **Cómo se mantiene:** cuando una ronda cierra un hallazgo, la regla se añade o se corrige aquí con su clave y se cita el hallazgo. La versión siguiente (v3) cierra el documento después de las rondas 4, 5 y 6 (Anexo C).
- **Cómo se leen las claves:** `INT-27` es «patrón 27 de la categoría Integridad de datos e IA». `H-V150` es un hallazgo de la bitácora. `v20` es una versión de la bitácora. Todo está explicado en los Anexos D a G.

---

## 1. Principios y reglas de producto

*Madurez: sólido para el texto oficial de los principios; las reglas 1.2 son decisiones de Raúl, construidas en distinto grado (se indica en cada una).*

### 1.1 Los nueve principios rectores (texto oficial)

**Fuente oficial:** `docs/patrones/Principios Apps Eskemma.txt` («Catálogo consolidado de principios rectores — Eskemma»). El texto de la columna central está copiado **literalmente**; si el archivo oficial cambia, prevalece el archivo y este cuadro se corrige.

| # | Principio | Texto oficial |
|---|---|---|
| 1 | Transparencia | Toda información presentada al usuario indica explícitamente su origen, metodología y limitaciones. No hay datos sin contexto visible. La interfaz nunca oculta cómo se obtuvo un resultado. |
| 2 | Trazabilidad | Cada dato tiene una cadena de atribución completa: fuente institucional, nivel geográfico nativo, fecha de corte y método de obtención. Esta cadena es visible en la interfaz. Se implementa mediante el botón "Ver razonamiento" —presente en todas las apps— que muestra al usuario el procesamiento o razonamiento de la IA para llegar al resultado presentado. Implementado ya en Moddulo; obligatorio en Sefix-AI y en todas las apps futuras de Eskemma. |
| 3 | Colaborador estratégico | Las apps proponen, sugieren, plantean y organizan. El usuario define, decide y aprueba. Ningún output es definitivo sin revisión explícita del usuario. El lenguaje de la interfaz refleja este rol en todo momento: ningún botón dice "Generar informe" sino "Proponer borrador"; ningún resultado se presenta como definitivo hasta que el usuario lo aprueba. |
| 4 | Editabilidad universal | Todo entregable generado por el sistema es editable antes de considerarse aprobado. Ningún documento llega a Moddulo ni se descarga sin el campo aprobado_por_usuario: true y la firma de autoría del usuario con fecha. |
| 5 | Resolución geográfica inteligente | El sistema presenta cada indicador en su nivel geográfico nativo y advierte explícitamente cuando agrega datos a un nivel superior. Nunca oculta una limitación de resolución geográfica. |
| 6 | No determinismo | El sistema nunca establece, define ni determina. Usa lenguaje de propuesta en toda la interfaz. El usuario es siempre el autor del resultado final. |
| 7 | Persistencia | Todos los datos generados, editados y aprobados por el usuario se almacenan correctamente en Firestore con su estado, autoría, historial de versiones y timestamp. Ningún resultado de valor se pierde por cierre de sesión, error técnico o cambio de dispositivo. La sesión de trabajo es recuperable en cualquier momento. |
| 8 | Oportunidad | Los datos presentados son siempre los más recientes disponibles para cada indicador. El sistema muestra la fecha de corte de forma prominente y alerta al usuario cuando un dato supera un umbral de antigüedad definido por familia de indicadores (por ejemplo: datos censales con más de 10 años, datos de seguridad con más de 6 meses). Cuando existe histórico, el sistema lo presenta como serie, no solo como valor puntual. |
| 9 | Veracidad | Toda información y dato utilizado está sustentado en fuentes oficiales, académicas o reconocidas, verificables en la realidad. Las fuentes generadas por IA se marcan explícitamente como tales y se distinguen de las fuentes institucionales. El usuario puede acceder al origen primario de cualquier dato desde la interfaz. No se presenta información que no pueda ser verificada o que tenga confiabilidad estimada sin advertencia visible. |

**Qué cambia respecto de la v1.** La v1 traía un «resumen de trabajo» de cada principio, reconstruido de memoria. Se retira. Cinco principios decían menos que el texto oficial: Trazabilidad (el botón «Ver razonamiento» en **todas** las apps y la cadena de atribución completa), Editabilidad (la aprobación con firma y fecha aplica también a **descargas**, no solo a «definitivo»), Persistencia (incluye cambio de dispositivo y sesión recuperable), Oportunidad (umbrales por familia de indicadores y presentación como serie) y Veracidad (las fuentes generadas por IA se distinguen de las institucionales y se puede llegar al origen primario).

### 1.1.1 Qué pide cada principio y en qué punto está el sistema

*Madurez: por validar. Es una lectura de Claude, hecha con la bitácora v21 y los datos de Code en `39706f4`; la ronda 6 (revisión contra los nueve principios) la confirma o la corrige. Donde no hay dato se dice «sin dato».*

| # | Principio | Estado a hoy | Dónde |
|---|---|---|---|
| 1 | Transparencia | **Parcial.** El Reporte F2 aprobado lleva una línea de trazabilidad; los PDF y DOCX de F1, F3, PESTEL y Fontana no declaran procedencia ni aprobación | 6.2; H51 |
| 2 | Trazabilidad | **Pendiente.** «Ver razonamiento» existe en los chats de F1, F2 y F3 y no se propagó al resto; Fontana ya guarda los datos (`toolCalls`) y no los muestra. Sigue abierto en la bitácora (H01); sin re-verificar en esta ronda | H01 |
| 3 y 6 | Colaborador estratégico; No determinismo | **Cerrado en lo textual** el 2026-10-07 (Grupo 3). Todo texto nuevo de interfaz pasa la revisión de lenguaje de propuesta | H02 |
| 4 | Editabilidad universal | **Parcial.** `m1-approve` y `resultados/aprobar` guardan autor y fecha; `veredicto/aprobar`, la aprobación de motores y el análisis finalizado aprueban con un booleano sin autor ni fecha. **Ninguna descarga ni exportación exige la aprobación** | 6.2; H03 |
| 5 | Resolución geográfica inteligente | Sin dato en esta ronda; lo audita la ronda 6 | — |
| 7 | Persistencia | **Parcial.** Historial unificado para el M1 de F2, los resultados y asignaciones de F3 y los cierres de fase. Sin historial: F1, el análisis finalizado (`dvs`), síntesis, veredicto y Reporte F3; PESTEL y Fontana no usan el historial unificado | 4.7; 8.4 |
| 8 | Oportunidad | **Pendiente** («umbrales por familia», H04). La vigencia del análisis de origen sí se avisa (PESTEL ↔ F2) | H04 |
| 9 | Veracidad | **Parcial.** Los patrones `INT-05`, `INT-07` e `INT-17` cubren «no inventar» y «lo ausente se dice como ausente». Marcar las fuentes generadas por IA y llegar al origen primario: sin dato | 3.3 |

### 1.2 Reglas de producto que gobiernan todo el ecosistema

*Las reglas 1 a 7 vienen de la v1 (decisiones de Raúl del 2026-11-14 y 2026-11-15). Las reglas 8 a 12 son decisiones posteriores. Cada una dice si está construida.*

1. **La persona es la dueña y quien decide el proyecto; el sistema es un colaborador estratégico.** El sistema propone, prepara y actualiza lo que puede; no decide por la persona (Principios 3 y 4).
2. **La trazabilidad no es un bloqueo.** Debe quedar constancia de lo que produjo la IA, de lo que recomendó y de lo que decidió la persona; pero esa constancia nunca impide actualizar el proyecto.
3. **Las fases de Moddulo son iterativas, no lineales.** Una persona puede volver a una fase cerrada, actualizar su información y seguir; el proyecto avanzado no es un motivo para negarle el cambio.
4. **Una fase cerrada puede reabrirse siempre.** Al reabrir, el sistema actualiza automáticamente lo que pueda hacerse en automático y **siempre avisa**; cuando no pueda (o no deba) hacerlo solo, **pide la decisión de la persona**. Detalle en la sección 4. *Hoy no se cumple: no existe la reapertura de una fase (H-V27) y el 409 `fase_cerrada` sigue como contención provisional.*
5. **La pantalla no afirma lo que el servidor no confirmó** (familia H17, H25, H67, H75): ni un guardado, ni un informe «completo», ni un vínculo. Cuando no se sabe, se dice «no se pudo confirmar».
6. **Todo ajuste o regeneración crea una versión, y la persona puede volver a la anterior** (Raúl, 2026-11-15). El sistema asegura la consistencia e integridad de los contenidos y de las decisiones por versión: al volver a una versión, vuelve con ella lo que se aprobó y decidió en ese momento (Principio 7). *Construido para el M1 de F2 y los resultados de F3; falta el resto (4.7).*
7. **Modelo general de app** (Raúl, 2026-11-15): toda app tiene, como mínimo, **pestañas** (al menos una con la vista por defecto), un **lienzo** (canvas) y un **chat** con el asistente de IA; y, por el principio 2, el botón **«Ver razonamiento»**. Según la naturaleza de cada app se evalúa si el diseño se mantiene o requiere ajuste. Detalle en la sección 5.
8. **Toda llamada a un modelo requiere autorización explícita de la persona, con el costo a la vista** (Raúl, v20). En el chat con adjuntos, enviar el mensaje es la autorización; en lo demás, un aviso con confirmación. Una clave falsa que llega al proveedor cuenta como llamada al modelo. Patrón: `INT-27`. *Construido en Moddulo; Fontana y PESTEL no lo usan todavía (8.4).*
9. **Los topes rechazan, nunca recortan en silencio** (Raúl, v20). El presupuesto de lectura de documentos (150 000 tokens) **avisa** y ofrece un interruptor «usar / no usar»; no corta. Patrones: `INT-28` e `INT-20`. *Aviso construido; el interruptor con efecto va en el Corte 2.*
10. **Identidad visible: la persona se ve con su `userName`, no con «Tú»** (Raúl, H-V120). Todo historial futuro (Fontana, PESTEL, otras apps) lo hereda. La bitácora conserva «Tú» solo como respaldo si el nombre falta (patrón `DIS-05`). Para otros colaboradores falta decidir (H-V116) si el nombre se copia al invitar o se lee.
11. **Solo la persona dueña elimina definitivamente un documento** (Raúl, 2026-12-31; H-V221 y H-V227). La co-consultora no ve «Eliminar definitivamente»; el servidor contesta 403 `solo_duenio`. Se repensará cuando se trabaje la versión colaborativa. *Decisión aún sin registrar en `CLAUDE.md`.*
12. **Los documentos del proyecto son insumo con reglas propias** (Raúl, v20 y 2026-12-31). Caché de 1 hora; avisos de costo sin cifras en dólares; calibración de tokens con «Autorizo»; cada análisis registra qué documentos y versiones usó, y un documento nuevo después de aprobar es un **aviso, nunca un bloqueo** (Corte 3). *Ingesta construida (Corte 1); consumo en el chat y registro por análisis: por construir (Cortes 2 y 3).*

---

## 2. Mapa del ecosistema

*Madurez: sólido para lo construido; propuesto para los arquetipos.*

### 2.1 Nombres vigentes

| Nombre | Qué es | Nombres antiguos que ya no se usan |
|---|---|---|
| **Eskemma** | El ecosistema digital completo | — |
| **Moddulo** | App de proyectos de comunicación política en 9 fases iterativas (F1 Propósito, F2 Exploración, F3 Investigación, F4 Diagnóstico, F5 Diseño Estratégico, F6 Diseño Táctico, F7 Gerencia, F8 Seguimiento, F9 Evaluación) | — |
| **Centinela** | La sección del sitio que aloja varias apps del ecosistema (Pestel, Fontana y otras) | **«Monitor»**: nombre inicial de esta sección |
| **Sefix** | Dashboard de datos electorales de México | — |
| **Sefix-AI** | App de Eskemma especializada en el tratamiento de datos electorales; vive en una pestaña de Sefix | **«Data-I»** |
| **Recursos** y **Academy** | Sección de recursos (20 apps del plan) y cursos y talleres (9 apps se vinculan con Academy) | — |

*Corrección de nombres (Raúl, 2026-12-31): en los documentos se escribe Sefix-AI, no Data-I, y Centinela, no Monitor. El catálogo de principios ya dice Sefix-AI.*

### 2.2 Cómo se organiza

- **Moddulo** organiza el proyecto en 9 fases iterativas. Está pulido el funcionamiento de F1, de F2 y de su conexión con la app Pestel (Centinela). F3-Investigación tiene hoy **una app vinculada: Fontana**. F4 a F9 son pantallas «Módulo en construcción» sin lógica (4.7).
- **Las apps** (35 en el plan, Anexo A) se alojan en **Sefix** (1), **Centinela** (14) o **Recursos** (20), y 9 se vinculan con **Academy**. Están construidas Fontana y Pestel (más el dashboard de Sefix, que no es una app de IA); el resto está por desarrollar (2.3).
- **Arquetipos** (lectura de Claude a partir de la descripción breve y la familia metodológica del plan; Raúl la corrige cuando haga falta): permiten saber qué patrones pesan en cada app.

| Arquetipo | Apps | Patrones que más pesan |
|---|---|---|
| Datos y documentos con chat y lienzo | 5 | núcleo de agente, lienzo, `stop_reason`, tope de tamaño de documento, lectura segura de documentos |
| Monitoreo continuo con alertas | 5 | tarea programada, histórico, alertas, vigencia de datos |
| Análisis de texto y medios | 5 | corpus de entrada, límites del modelo, citas y fuentes |
| Instrumentos de campo y captura de respuestas | 11 | diseño del instrumento, captura, atribución, vínculo con Academy |
| Diagnóstico interno con formularios | 4 | guardado honesto, aprobación, versionado |
| Segmentación y mapeo | 5 | entradas de otras apps, huella de origen |

- **Decisión de Raúl (2026-11-14):** las apps se tratan **individualmente**; la posible fusión de varias en una se revisará más adelante.
- **Dato de prioridad:** las dos apps «muy alta» (**Radar** y **Vigía**) son de **monitoreo**. *(Corrección de Raúl, 2026-11-15: la v0 decía que debían apoyarse en Pestel y no en el diseño de Fontana. Es incorrecto.)* También ellas siguen el **modelo general de app** (pestañas, lienzo y chat; sección 5): las pestañas muestran la información de monitoreo por defecto; el chat afina la especificidad o los objetivos de cada consulta; y el lienzo presenta, de forma profesional, los resultados que el sistema procesa. De Pestel se toma la **lógica de monitoreo** (tarea programada, histórico, alertas, vigencia del dato), no el diseño de pantalla.

### 2.3 Qué hay construido a hoy (`39706f4`)

*Madurez: sólido (Code lo comprobó en el código; no se probó en navegador).*

| App | Qué existe | Historial unificado | Autorización de IA | Lectura segura de PDF |
|---|---|---|---|---|
| **Moddulo** (F1 a F3) | 47 rutas bajo `app/api/moddulo`; páginas de propósito, exploración, investigación y documentos | Sí (12 escritores, lector, panel, «volver») | Sí (`generate-m1-express`, chat con adjuntos, web-context, sugerir y verificar territorio) | Sí (chat y documentos) |
| **Pestel** (Centinela) | 32 rutas bajo `app/api/centinela/pestel`; la página «Exportar Matriz PESTEL» es un placeholder | **No** (solo un nivel de constancia, `aprobacionAnterior`; el vínculo con F2 sí vive en el historial de Moddulo) | **No** (genera con modelo sin ese contrato; topes de consumo pendientes) | **No** (`upload-source` usa la lectura vieja; H-V145, H-V147) |
| **Fontana** (Centinela) | 21 rutas bajo `app/api/fontana` (chat SSE, familias, series, sesión, reporte asíncrono, vincular-moddulo) | **No** (sus entregas a F3 sí quedan en el historial de Moddulo) | **No** (el chat y el reporte llaman al modelo sin autorización; H-V139) | **No** (`adjunto` usa la lectura vieja; H-V144, H-V147) |
| **Dashboard de Sefix** | 24 rutas bajo `app/api/sefix` | No | No (no llama al modelo) | n/a |
| **Sefix-AI** (T06) | **No existe todavía.** El nombre solo está reservado en `types/f3.types.ts:20` | — | — | — |

Ninguna otra app del plan (Anexo A) tiene código. Los identificadores de técnica `T01` a `T35` solo existen como nombres en `types/f3.types.ts`.

---

---

## 3. Catálogo de patrones

*Madurez: sólido. Cada patrón sale de código construido y verificado en la bitácora. La clave de cada patrón es **permanente**; el detalle y la evidencia están en las entradas citadas.*

### 3.1 Cómo leer el catálogo

Este catálogo une **tres capas** que hasta la v1 vivían por separado: (1) la **tabla de síntesis de la bitácora v16** (59 patrones, ya agrupados en la v1 de este documento), (2) los **patrones numerados 1 a 21** que registraron las bitácoras v19 y v20, y (3) los **patrones 22 a 34** de la v21. Total: **93 patrones**. Cada fila trae:

- **Clave:** categoría y número de orden (`INT-27`). Los patrones de la v16 conservan el orden de la v1; los nuevos se añaden al final de su categoría.
- **Qué hacer al construir algo nuevo:** la regla, en una frase.
- **Entradas:** hallazgos de la bitácora que la sustentan.
- **Origen:** `v16`, o la versión de la bitácora y el número que el patrón tenía allí (`v20 n.º 14`). El Anexo G traduce esos números a claves.
- **Otras:** otras categorías en las que también pesa.

| Categoría | Clave | Patrones | De la v16 | De la v19 a la v21 |
|---|---|---|---|---|
| Seguridad (3.2) | `SEG` | 10 | 5 | 5 |
| Integridad de datos e IA (3.3) | `INT` | 30 | 26 | 4 |
| Arquitectura de datos (3.4) | `ARQ` | 8 | 7 | 1 |
| Ciclo de vida de recursos (3.5) | `CIC` | 7 | 6 | 1 |
| Versionado, historial y «volver» (3.6) | `VER` | 8 | 0 | 8 |
| Proceso de desarrollo (3.7) | `PRO` | 20 | 10 | 10 |
| Diseño visual (3.8) | `DIS` | 9 | 4 | 5 |
| Documentación viva (3.9) | `DOC` | 1 | 1 | 0 |
| **Total** | | **93** | **59** | **34** |

*La categoría «Arquitectura entre apps» de la v1 no tenía patrones propios: su contenido es el contrato de la sección 6. La categoría `VER` es nueva en la v2 porque ocho de los patrones recientes tratan del historial y del «volver».*

### 3.2 Seguridad (10)

| Clave | Patrón | Qué hacer al construir algo nuevo | Entradas | Origen | Otras |
|---|---|---|---|---|---|
| `SEG-01` | Clasificar por estructura, no por texto | 401, 403, red y causa del fallo del modelo se distinguen por estado o tipo; cada clase tiene su texto y su salida; nunca se muestra ni se registra el texto del proveedor | H40, H45 | v16 | INT |
| `SEG-02` | Operación como parte del patrón | Alarma sobre la causa operativa (saldo), costo por unidad medido y margen de tiempo medido en el entorno real | H45, H46 | v16 | DOC |
| `SEG-03` | Verificación segura en base real | Script que crea datos marcados, simula, respalda, limpia comprobando la marca y cuenta antes y después | H62 | v16 | PRO |
| `SEG-04` | Reglas de update cerradas, sin denylist | Una regla de update es una lista cerrada o está cerrada; los campos que solo un servidor fija no se abren al cliente; una guarda estática vigila el texto; sin emulador se compara lo publicado, se valida con `--dry-run` y se hace un humo posterior | H68 | v16 | — |
| `SEG-05` | Scripts de datos de prueba idempotentes | Idempotencia por lote, simulación con el total real, adopción de lo que crea la app con reglas explícitas y autoprueba de protegidos; conteo antes y después | H62 y H69 | v16 | PRO |
| `SEG-06` | Siembras de verificación marcadas y con confirmación tecleada | Siembras de verificación marcadas y con confirmación tecleada (`[C4C-PRUEBA]`, `c4cPrueba: true`, frase exacta distinta por corte para sembrar y para limpiar), con las MISMAS piezas que las rutas, sin cookies, sin handlers y nunca un modelo. | C4C-PRUEBA (v19) | v19 n.º 13 | — |
| `SEG-07` | Siembras de verificación con confirmación tecleada | Siembras de verificación con confirmación tecleada (`SEMBRAR C4C-PRUEBA ADJ`, `LIMPIAR C4C-PRUEBA ADJ`) y datos marcados `[C4C-PRUEBA]`, con las mismas piezas que las rutas y sin modelo. | Ronda de adjuntos (v20) | v20 n.º 21 | — |
| `SEG-08` | Reglas de Storage | Las `allow` se combinan con OR y no hay `deny`; para proteger una carpeta se EXCLUYE de la regla amplia; sobrescribir el contenido de un objeto también es `create`, así que hace falta `resource == null` (reglas-storage, reglas-storage-2; H-V160). Solo el bloque R contra producción lo demuestra. | H-V160 | v21 n.º 22 | — |
| `SEG-09` | Leer archivos no confiables en un proceso hijo vigilado desde fuera | Leer archivos no confiables en un proceso hijo vigilado desde fuera (tiempo y memoria, `SIGKILL`), con la muerte clasificada (cuenta o no para el freno) y sin lectura de respaldo en proceso (docs-1a-1c-1 a 3b; H-V161). | H-V161 | v21 n.º 23 | — |
| `SEG-10` | Línea de registro con vocabulario cerrado | Línea de registro con vocabulario cerrado (`resultado=`, `causa=`, `infra=`) probada contra ids, nombres y rutas; el log nunca interpola datos del usuario (1b-log H-V169; B2 y B3a: lista EXACTA de pares permitidos en lugar de patrones amplios). | H-V169 | v21 n.º 25 | — |

### 3.3 Integridad de datos e IA (30)

| Clave | Patrón | Qué hacer al construir algo nuevo | Entradas | Origen | Otras |
|---|---|---|---|---|---|
| `INT-01` | Nodo de aprobación con copia congelada y huella | Si un resultado alimenta procesos posteriores: registrar `{por, en, huella}`, congelar una copia que es lo único que se consume y poner la compuerta en el servidor dentro de la transacción | H38, H50 | v16 | ARQ |
| `INT-02` | La serialización del prompt no entra al hash | El hash se calcula sobre el objeto guardado; se fija con una prueba de valor literal | H46 | v16 | — |
| `INT-03` | Lo aprobado es lo consumido | Los topes de entrada se declaran, se miden y fallan de forma visible; nunca recortan en silencio | H46 | v16 | — |
| `INT-04` | Idempotencia en operaciones encadenadas | Un reintento completa lo faltante sin reescribir lo hecho; dos escrituras de un mismo hecho van en una sola actualización | H41 | v16 | — |
| `INT-05` | No fabricar datos por defecto | Se omite lo no certificable; los literales de ejemplo de un prompt no se guardan como datos | H47 (y H05) | v16 | — |
| `INT-06` | Reglas de precedencia en prompts verdaderas para cada origen | Variantes por origen del dato, pruebas por anclas, resultados «sin daño visible, efecto no demostrado» se registran tal cual | H48 | v16 | — |
| `INT-07` | Procedencia declarada solo cuando es verdadera | Todo entregable derivado de un resultado aprobado dice de cuál (fecha, ajustes humanos) con una función pura única; para datos anteriores se dice que no hay registro; la condición sale de la fuente real de cada entregable | H51 | v16 | DIS |
| `INT-08` | Evaluar el cierre sobre la copia aprobada | Los criterios de cierre y sus recomendaciones se calculan sobre el mismo dato congelado que consumen los procesos posteriores, y las recomendaciones se redactan por origen del dato; cliente no calcula huellas | H52 | v16 | ARQ |
| `INT-09` | Cambio aguas arriba retira la aprobación con constancia | Modificar un resultado aprobado retira la aprobación en la misma escritura y deja constancia derivada de lo guardado; el reintento no pisa la constancia | H58 (y H03, H38) | v16 | — |
| `INT-10` | Umbral de calidad con justificación humana | El servidor exige justificación (con autor y fecha) por debajo del umbral; la señal visible se deriva del dato, no de un estado que una acción posterior limpia | H59 | v16 | — |
| `INT-11` | Los ajustes humanos viajan con lo aprobado y se atribuyen | Lo que una persona ajusta aguas arriba llega al proceso siguiente atribuido al analista y con su justificación; el motor sabe que es un juicio humano; lo desconocido se omite, no se inventa | H63 (y H58, H47) | v16 | — |
| `INT-12` | Un vínculo guarda la huella de su origen | El estado (igual, cambiado, versión nueva, no verificable) se deriva en el servidor al comparar; el aviso describe un estado y no se descarta; reimportar algo distinto pasa por el candado | H64 (y H50) | v16 | ARQ |
| `INT-13` | Cada rechazo con su texto y su siguiente paso | Cada código de rechazo tiene un texto que dice qué pasó, que nada cambió y qué control usar; un fallo de red se distingue de un rechazo y solo él ofrece reintentar; un proceso disparado por la URL no se repite tras cerrarlo | H67 (y H17, H40) | v16 | DIS |
| `INT-14` | La justificación viaja con lo aprobado | Un umbral que exige justificación deja una nota en el vínculo (solo cuando aplica; la omisión borra la anterior) y es visible donde se consume; no se emite al motor si es para la persona | H71 (y H59) | v16 | — |
| `INT-15` | Medir en solo lectura antes de construir guardas | Se mide el dato real, se fijan denominadores y se decide qué guardar; un literal que significa «ausente» se trata como ausente; el ejemplo de un prompt contamina los datos | H73 (y H47, H63) | v16 | PRO |
| `INT-16` | El formato de entrada de un prompt induce el de salida | Si el modelo copia algo que no debe, se mueve el dato fuera de lo que debe citar antes de añadir una prohibición | H74 | v16 | — |
| `INT-17` | Lo ausente se dice como ausente | Si el prompt exige citar, un marcador fijo («fuente no registrada») en lugar de omitir; el modelo no inventa y la persona ve la laguna | H74 (y H73) | v16 | — |
| `INT-18` | Una regla de ausencia con vigilante | Un predicado único para mostrar y serializar y una prueba de recorrido con excepciones explícitas y probada en negativo; un nivel desconocido no se pinta como una calificación | H73 (y H63) | v16 | DIS |
| `INT-19` | Un criterio informativo dice por qué | Mide solo lo verificable, explica con conteos y su efecto sobre los datos reales se mide antes; no reescribe lo ya guardado | H73 | v16 | DIS |
| `INT-20` | Un tope que corta no corta en silencio | Se lee la razón de parada, se marca como incompleto y se avisa; un guardado no declara «completo» lo no confirmado (pendiente) | H75 (y H17, H67) | v16 | DIS |
| `INT-21` | Una prueba de nombres para los textos de la interfaz | Lo que lee el modelo y la persona cita botones que existen: lista confirmada contra el código y un negativo con un nombre inventado | H78 (y H67) | v16 | DIS |
| `INT-22` | Lo que el sistema no hace no se promete como automático | Un prompt y una bienvenida describen el flujo real (qué se carga, cuándo y dónde se ajusta); una recomendación del producto no se enseña como bloqueo | H78 | v16 | DIS |
| `INT-23` | Un stream termina con una marca de fin positiva | El servidor envía SIEMPRE una marca de fin (precedida por las marcas de corte o de no guardado) y la pantalla trata su ausencia como interrupción; no se adopta el id ni se dice «listo» sin ella | H75 (y H17, H67) | v16 | DIS |
| `INT-24` | Un formato que no cabe se condensa con presupuesto por sección | Se fija un presupuesto por sección, las secciones obligatorias (las que dan transparencia) van completas y se recorta la elástica; lo que se pierde se declara y vive en otra pantalla; no se sube el tope hasta que quepa | H75 | v16 | DIS |
| `INT-25` | Toda llamada a un modelo lee la razón de parada | O declara por qué no hace falta; el inventario de las demás llamadas se hace con la primera corrección | H81 (y H75) | v16 | — |
| `INT-26` | Un ajuste humano llega a todos los consumidores del análisis | Incluidos los cálculos derivados (puntajes, tablas); si no, el producto se contradice | H82 (y H63) | v16 | — |
| `INT-27` | Autorización explícita de cada llamada al modelo | Autorización explícita de cada llamada al modelo, con variante de adjuntos: el servidor contesta 409 `requiere_autorizacion_ia` con `motivo`, y en el chat enviar el mensaje es la autorización. Una clave falsa que llega al proveedor sigue siendo una llamada al proveedor: las guías gratuitas solo incluyen pasos que el servidor rechaza antes del modelo. | Ronda de adjuntos (v20) | v20 n.º 14 | — |
| `INT-28` | Rechazar, nunca recortar | Los topes de insumos (archivos, páginas, caracteres) rechazan con un aviso que dice qué falló y qué NO se envió al modelo; no se recorta en silencio. | Ronda de adjuntos (v20) | v20 n.º 15 | — |
| `INT-29` | El cuerpo de `start()` de un stream de modelo lleva su propio `try/catch` | Un fallo del modelo es un evento de error al cliente más una línea de registro con la clase y el estado, nunca una excepción; una desconexión del cliente no es un fallo del modelo y no se registra como tal. | H-V150 | v20 n.º 16 | — |
| `INT-30` | Marcas de adjunto armadas por el servidor | Marcas de adjunto armadas por el servidor (`nombre` acotado y `tipo`): el cliente no escribe lo que el modelo «recordará»; la marca dice el nombre, no el contenido. | Ronda de adjuntos (v20) | v20 n.º 17 | — |

### 3.4 Arquitectura de datos (8)

| Clave | Patrón | Qué hacer al construir algo nuevo | Entradas | Origen | Otras |
|---|---|---|---|---|---|
| `ARQ-01` | Dependencia aguas arriba por huella | Todo derivado guarda la huella de su origen; todo cierre o consumo la compara con la vigente | H50, H46, H42 | v16 | CIC |
| `ARQ-02` | Estado derivado con una sola fuente | Una función pura de derivación que se ejecuta en cada relectura; no se limpia un aviso de forma optimista | H43, H49 | v16 | PRO |
| `ARQ-03` | Versionar la huella | Al cambiar lo que entra a la huella, sube su versión y cada vínculo se compara con la regla con la que se guardó; no hay relleno retroactivo; un cambio de nota es un estado propio | H71 (y H64) | v16 | INT |
| `ARQ-04` | Un desempate determinista | Si puede haber varios candidatos a «el vigente», regla explícita (fecha) y no el orden de la base; el invariante supuesto se mide | H76 (y H70) | v16 | INT |
| `ARQ-05` | Retirar una ruta con 410 y un contador mínimo | El 410 nombra lo que sí existe (leído en el código), no lee el cuerpo y no cambia por un fallo del contador; el contador no guarda datos personales y se escribe fuera del camino de la respuesta | H77 (y N5) | v16 | PRO |
| `ARQ-06` | Limitador por instancia con cota inferior declarada | Un tope por instancia protege la escritura; lo que se pierde se declara (total y sinSesion son cotas, `ultimaLlamada` puede ir atrasada) y se dice qué sí está garantizado | H77 | v16 | INT |
| `ARQ-07` | Un parámetro de URL que elige qué se muestra es entrada no confiable | Se valida contra lo que existe y nunca dispara una acción con costo; la regla en línea se extrae a una función pura y se fija con un oráculo fechado | H80 | v16 | PRO |
| `ARQ-08` | Documento como insumo del proyecto | Ingestar una vez, guardar por bloques inmutables, leer con presupuesto declarado, avisar y ofrecer un interruptor antes de recortar; el caché es solo costo y velocidad. | Ronda de documentos (v20) | v20 n.º 18 | — |

### 3.5 Ciclo de vida de recursos (7)

| Clave | Patrón | Qué hacer al construir algo nuevo | Entradas | Origen | Otras |
|---|---|---|---|---|---|
| `CIC-01` | Confirmación de impacto derivada del servidor | El texto del modal se arma con lo que el servidor reporta (líneas y huella); el candado va en el servidor | H39 (y H15) | v16 | — |
| `CIC-02` | Contención provisional con lo no bloqueado declarado | Se anota qué quedó a propósito sin bloquear y con qué decisión se resolverá | H42 (y H30) | v16 | — |
| `CIC-03` | Un recurso, un dueño | Las relaciones uno a uno se escriben por ambos lados en una sola transacción y se rechazan con un código estable cuando ya están tomadas; la papelera cuenta como tomado | H56 | v16 | ARQ |
| `CIC-04` | Un estado transitorio, un solo documento | El pendiente vive en un solo lugar y la pantalla lo deriva con una función pura; las acciones que lo cambian se rechazan con un código estable mientras exista | H65 (y H56) | v16 | ARQ |
| `CIC-05` | Aviso antes de salir, protección en el servidor | Una consulta barata, acotada y declarada en peso avisa lo que se perdería; nunca bloquea; la protección real es el candado del servidor | H66 (y H15) | v16 | DIS |
| `CIC-06` | Confirmar, no bloquear, sobre lo que la persona vio | Si lo que se importa tiene algo que decir (no aprobado, sesgos sin revisar, no vigente, confianza baja), el servidor pide confirmación con una huella opaca de lo que se vio; si lo vigente cambió mientras tanto, repite la pregunta; la misma función corre fuera y dentro de la transacción y el nivel se calcula antes de deduplicar | H70 (y H15, H39) | v16 | INT |
| `CIC-07` | Eliminar en pasos reintentables con lápida y constancia | El documento deja de ser visible primero (lápida), luego se borran los objetos, luego se limpia; repetir completa lo pendiente (docs-1a-2b; H-V194, H-V195). | H-V194, H-V195 | v21 n.º 26 | — |

### 3.6 Versionado, historial y «volver» (8)

| Clave | Patrón | Qué hacer al construir algo nuevo | Entradas | Origen | Otras |
|---|---|---|---|---|---|
| `VER-01` | «Volver» como acto versionado con pregunta y confirmación | La primera petición contesta 409 con huella y líneas de impacto; la segunda confirma con la huella. La huella lleva el puntero, la versión elegida y la vigente, y nunca uid ni contenido. La poda entre pregunta y confirmación vence la huella y nunca restaura otra versión. | «Volver» en F3 y F2 (C4b, C4c) | v19 n.º 1 | — |
| `VER-02` | El «volver» no toca otras apps y lo dice | Nunca lee ni escribe el origen (PESTEL); si el proyecto está vinculado, la pantalla avisa que no se actualiza nada allá. | «Volver» en F2 (C4c) | v19 n.º 2 | — |
| `VER-03` | La versión previa (la «Versión 1») nace dentro del primer evento | La versión previa (la «Versión 1») nace dentro del primer evento y no tiene fecha ni autor; se dice así, con una nota y, si se puede, un botón. El caso de la desvinculación no ofrece botón que siempre fallaría. | C4b y C4c | v19 n.º 3 | — |
| `VER-04` | Datos aditivos y opcionales en el evento o el contenido | Datos aditivos y opcionales en el evento o el contenido (`detalle.volvioAVersion`, `generadoEn`): se omite la clave antes que inventar un valor o escribir `null`; un dato nuevo no es retroactivo y las filas antiguas siguen diciendo lo que siempre dijeron. | C4b y C4c | v19 n.º 4 | — |
| `VER-05` | Una fecha original sobrevive a las cadenas de «volver» | Una fecha original sobrevive a las cadenas de «volver» si es un dato propio (`recuperadoDe.generadoEn`) y no se reutiliza un campo que «volver» reescribe (`creadoEn`). | C4b y C4c | v19 n.º 5 | — |
| `VER-06` | La proyección viva y el contenido de la versión se separan | La proyección viva y el contenido de la versión se separan (`contenidoBase` frente a `contenidoDe`): un campo que solo describe el origen o la fecha no debe entrar a la huella del vivo, o provoca deriva en todo proyecto con historial. Se fija con hashes literales tomados del código anterior. | C4c; 2c | v19 n.º 6 | — |
| `VER-07` | El lector agrega campos aditivos con 0 lecturas extra | El lector agrega campos aditivos con 0 lecturas extra reutilizando lo que ya leyó (`motivo`, `vinculoPestel`, `previa`, `volvioAVersion`). | C4a y 2c | v19 n.º 7 | — |
| `VER-08` | Guard por `revision.n` capturado antes del modelo | Guard por `revision.n` capturado antes del modelo y comparado dentro de la transacción (H-V48), con su límite declarado (solo ve escritores que suben `revision.n`). | H-V48 | v19 n.º 10 | — |

### 3.7 Proceso de desarrollo (20)

| Clave | Patrón | Qué hacer al construir algo nuevo | Entradas | Origen | Otras |
|---|---|---|---|---|---|
| `PRO-01` | El nombre del parámetro dice su fuente real | No alimentar «fase cerrada» con un modo de pantalla; tabla de pruebas que reproduce el defecto | H49 | v16 | — |
| `PRO-02` | Pruebas con la forma real del dato | Las pruebas de caracterización usan la forma tomada de documentos reales; las afirmaciones del diagnóstico son hipótesis hasta verificarlas | H55 | v16 | — |
| `PRO-03` | Pruebas independientes del calendario | Todo resultado que depende de la fecha fija el reloj | H61 | v16 | — |
| `PRO-04` | Unir texto de servidor y frase fija con una función | La puntuación se cuida en un solo lugar y una prueba que fijaba el defecto se invierte a propósito; se busca el patrón en el resto del código | H72 | v16 | DIS |
| `PRO-05` | Una anomalía no reproducida se registra, se caracteriza y no se «corrige» | Se explica con la evidencia, se fija con una prueba que pasa contra el código vigente y se comprueba que no es vacua; no se construye una corrección especulativa | Lecciones de proceso (v13) | v16 | — |
| `PRO-06` | Medir un cambio de prompt con el modelo real, acotado | Tope de costo autorizado, definición estricta de defecto, detector con revisión manual, muestra declarada indicativa y ronda de ajuste cerrada | H74 | v16 | INT |
| `PRO-07` | Medir un prompt antes y después con un criterio único | Mismos escenarios, mismo criterio de defecto en ambas columnas, tope de costo, n declarada indicativa y lectura manual de lo que no estaba en la lista | H78 (y H74) | v16 | INT |
| `PRO-08` | Medir en solo lectura antes de retirar un camino | Se cuenta a quién afectaría con el denominador declarado; el retiro es un paso aparte | H79 (y H77) | v16 | ARQ |
| `PRO-09` | Un límite de la plataforma se contrasta con el tiempo medido | Se mide la velocidad y la duración real de la generación y se compara con `maxDuration` del plan antes de fijar el tope de tokens o el diseño del formato; una prueba estática fija el valor declarado | H75, H31 | v16 | ARQ |
| `PRO-10` | Ciclo de trabajo | Diagnóstico → plan → revisión crítica → construcción → verificación en navegador → commit; caracterización primero, prueba en negativo, límites declarados, un commit por tema | Lecciones de proceso | v16 | — |
| `PRO-11` | Caracterización primero; un snapshot «que no se edita» solo se actualiza con permiso explícito | Caracterización primero; un snapshot «que no se edita» solo se actualiza con permiso explícito, con tabla antes → después y comprobando que cambian únicamente las huellas esperadas. | Ronda del historial (v19) | v19 n.º 8 | — |
| `PRO-12` | Cableado paralelo y regla de tres (H-V100) | Se copia el cableado una vez, se registra la deuda con su disparador y se unifica en la tercera fase. | H-V100 | v19 n.º 9 | — |
| `PRO-13` | El mock fiel | El mock no expande las claves con puntos y no modela el aislamiento; las pruebas lo hacen como Firestore real y la carrera se simula con documentos releídos distintos. Lo que el mock no puede probar se declara y se verifica en la guía. | Ronda del historial (v19) | v19 n.º 11 | — |
| `PRO-14` | Mock fiel y escáner estático de consola | El mock no puede probar lo que Firestore real hace; lo que no puede probar se declara y se verifica en la guía; el escáner estático busca registros que filtren datos. | Ronda de documentos (v20) | v20 n.º 19 | — |
| `PRO-15` | La fecha del commit se comprueba contra `date +%y-%m-%d` | La fecha del commit se comprueba contra `date +%y-%m-%d` antes de entregar, en el primer renglón de la `.msg` y en las notas de `CLAUDE.md`; un commit subido con fecha equivocada no se reescribe, se rectifica en un commit de documentación aparte. | docs-fechas (v20) | v20 n.º 20 | — |
| `PRO-16` | Rastreo de archivos de Next | Una ruta dinámica con `process.cwd()` mete el repo entero en la función; medir siempre el `.nft.json` tras `next build`; los scripts que lanza la ruta se incluyen a mano (1c-2a/2b; H-V186). | H-V186 | v21 n.º 24 | — |
| `PRO-17` | Interruptor de pantalla apagada hasta el corte que cierra la promesa de los textos | Interruptor de pantalla apagada hasta el corte que cierra la promesa de los textos (constante `false` + variable pública solo en desarrollo); las rutas pueden ir a `main` antes que la pantalla (docs-1b-A; H-V204). | H-V204 | v21 n.º 28 | — |
| `PRO-18` | Medir en un entorno desechable y retirarlo | Ruta temporal solo en vistas previas, mediciones registradas, ruta borrada con diff vacío contra el commit anterior (vista-previa-diag, diag-retiro). | vista-previa-diag, diag-retiro | v21 n.º 31 | — |
| `PRO-19` | Cifras provisionales de límites duros | Cifras provisionales de límites duros (12 s, 900 MB, 3 golpes): se fijan con spike en una máquina y se declaran como piso hasta medir en el entorno real (S, V; H-V175, H-V176). | H-V175, H-V176 | v21 n.º 32 | — |
| `PRO-20` | La duración de una operación se acota con un tope de producto y se mide | Eliminar actúa sobre todas las versiones de un nombre (máximo 10), así que el peor caso queda lejos del `maxDuration` de 20 s; medido en local ≈ 0,5 s + 0,25 s por versión y pendiente de medir en Vercel (docs-1b-C2; H-V223). | H-V223 | v21 n.º 34 | — |

### 3.8 Diseño visual (9)

| Clave | Patrón | Qué hacer al construir algo nuevo | Entradas | Origen | Otras |
|---|---|---|---|---|---|
| `DIS-01` | Mostrar la diferencia, no el inicio | Ventana alrededor de la primera discrepancia, con elipsis solo donde se cortó y el valor completo accesible; la normalización va en la comparación | H44 | v16 | — |
| `DIS-02` | Indicador de proceso en cada zona posible | Toda acción larga se ve desde cualquier zona de la pantalla; convención de color y `role` | H49, H23 | v16 | — |
| `DIS-03` | Contraste medido contra el fondo real | Ratios declarados sobre el fondo compuesto con los hex reales; convención por modo (marrón en claro, amarillo en oscuro) y token de texto aparte | H60 (y H23) | v16 | — |
| `DIS-04` | Un aviso por cada forma del estado y junto a su control | El texto tiene una variante por lo que ocurrió (agregada, cambiada, retirada), no afirma lo que no pasó, y se muestra donde está la acción que lo resuelve; lo no alcanzable desde la pantalla se declara como solo probado en unidad | H72 (y H17, H67) | v16 | INT |
| `DIS-05` | Identidad visible (decisión de Raúl, H-V120) | Quien mira se ve con su `userName` (que trae la sesión con 0 lecturas extra) y, si falta, con «Tú»; no se guarda en eventos ni en registros del servidor. Todo historial futuro (Fontana, PESTEL, otras apps) lo hereda. Para otros colaboradores está por decidir (H-V116) si el `userName` se copia a `collaborators[]` al invitar o se lee. | H-V120 | v19 n.º 12 | — |
| `DIS-06` | Operación de pantalla con bloqueo síncrono por nombre | Operación de pantalla con bloqueo síncrono por nombre (ref antes de cualquier `await`), `aria-disabled` en vez de `disabled`, una sola región viva, tiempo máximo que aborta solo la espera y caso ambiguo que dice solo «según la lista» (docs-1b-C1/C2). | docs-1b-C1, docs-1b-C2 | v21 n.º 27 | — |
| `DIS-07` | Confirmación que debe caducar sola | Una marca «ya confirmé la salida» evita el segundo aviso del navegador, pero se apaga a los 2 s por si la navegación se cancela (B3c; H-V217). | H-V217 | v21 n.º 29 | — |
| `DIS-08` | El texto de confirmación se comprueba contra lo que de verdad se guarda | El texto de confirmación se comprueba contra lo que de verdad se guarda (la constancia guarda también el número de versión; el texto pedido no lo decía; C2; H-V225). | H-V225 | v21 n.º 30 | — |
| `DIS-09` | Diálogo de confirmación propio y accesible para lo que no se deshace | Diálogo de confirmación propio y accesible para lo que no se deshace (`alertdialog`; foco inicial en el botón seguro, «Cancelar»; Tab atrapado entre los dos botones; Escape y clic en el fondo no cierran mientras la petición está en curso; el error se muestra dentro del diálogo; al cerrar, el foco vuelve a su origen o al encabezado de la lista). Verificado en navegador (docs-1b-C2; H-V226). | H-V226 | v21 n.º 33 | — |

### 3.9 Documentación viva (1)

| Clave | Patrón | Qué hacer al construir algo nuevo | Entradas | Origen | Otras |
|---|---|---|---|---|---|
| `DOC-01` | Documentación con cobertura real | Contrato estable verificado contra el código (archivo y función), separado de lo provisional; el detector de frescura se amplía a lo que la documentación describe y se prueba en negativo | H53 | v16 | — |


---

## 4. Regla de propagación en procesos iterativos (patrón central)

*Madurez: **propuesto** para el modelo (la regla de producto la fijó Raúl; el modelo R1/R2/R3 sigue por validar) y **sólido** para lo que ya existe (4.3) y para la matriz de 4.6, que Code leyó del código en `39706f4` sin probarla en navegador.*

### 4.1 El problema

Las fases son iterativas. Si la persona cambia algo en una fase temprana (reentrega desde una app, un análisis nuevo, una edición) cuando el proyecto ya avanzó, lo que se derivó después (resultados aprobados, síntesis, veredicto, reportes) queda desfasado. Hoy el sistema contiene el problema de forma **provisional**: bloquea (409 `fase_cerrada`, bloqueos por Reporte F3). Esa contención **contradice** la regla 1.2.4 y está declarada como transitoria (H30, H42, H-V46).

**Una regeneración también es un ajuste** (Raúl, 2026-11-15): produce las mismas consecuencias que una edición y debe tratarse igual. Por eso rige la regla 1.2.6: toda regeneración o ajuste crea una **versión**, la persona puede **volver a la versión anterior**, y el sistema asegura la **consistencia e integridad de contenidos y decisiones por versión**.

*Consecuencia de diseño (observación de Claude, ya construida en parte):* volver a una versión anterior es **también un cambio** y propaga como cualquier otro: lo que se derivó de la versión que se abandona hay que revisarlo (R1 o R2). Y exige que cada versión guarde **junto** su contenido, sus aprobaciones y la huella de sus insumos. Hoy «volver» existe para el M1 de F2 y para los resultados de F3 (4.7); lo derivado todavía no se marca como desfasado tras un «volver» (H-V91).

### 4.2 Modelo propuesto

**Estados de una fase:** *abierta*, *cerrada* y *reabierta*. «Cerrar» crea un **punto de control** (el Reporte, con la huella de sus insumos); no es un candado. Reabrir siempre es posible y crea una **revisión nueva** sin borrar la anterior (trazabilidad sin bloqueo).

**Tres respuestas ante un cambio aguas arriba:**

| Respuesta | Cuándo | Qué hace el sistema | Ejemplo |
|---|---|---|---|
| **R1. Automática, con aviso** | El cambio solo afecta la vigencia o la consistencia de un derivado y **no toca una decisión de la persona ni una recomendación de la IA ya entregada** | Compara la huella del origen, marca lo derivado como «desactualizado», recalcula lo que es una función pura (tablas, puntajes) y muestra qué cambió. **Si hace falta regenerar con IA**, lo propone tras su revisión y **la persona lo autoriza** (ver 4.5) | el análisis de origen cambió: el vínculo muestra «hay una versión más nueva» (H64) |
| **R2. Propuesta y decisión de la persona** | El cambio afecta algo que la persona aprobó, ajustó o decidió, o una recomendación de la IA | Calcula el impacto (qué se invalida y qué se podría regenerar), lo muestra con la huella de lo que la persona vio y **espera su decisión**: mantener, regenerar, reaprobar | reemplazar un análisis aprobado: candado H15 que confirma y no bloquea (H39, H70) |
| **R3. Nunca** | — | Sobrescribir en silencio, bloquear la actualización o decidir por la persona | la reentrega que pisaba un resultado aprobado sin avisar (hallazgo de Fontana ↔ F3, corregido desde C3b) |

**Regla común a las tres:** toda llamada al modelo requiere **autorización de la persona**, con el costo visible (regla 1.2.8). R1 y R2 se distinguen por si se toca algo que la persona decidió, no por si hay IA.

**Registro:** cada propagación deja constancia: qué cambió, qué la disparó, qué decidió la persona y **en qué versión**.

**Cómo se marca lo desactualizado (adoptado del diagnóstico de Code):** se **compara al leer**, con una función pura, y no con una bandera escrita; y cada derivado registra **de qué depende** (`dependeDe`). Patrones `ARQ-02` y `ARQ-01`.

### 4.3 Lo que ya existe (sólido)

- Dependencia aguas arriba por huella (H50) y huella de origen versionada con `verificarOrigen` (H64, H71).
- Candado de confirmación de impacto con huella, que confirma y no bloquea (H15, H39, H70). Hoy cubre: reemplazo del análisis finalizado, reabrir el M1, importar, vincular y desvincular PESTEL, «Nuevo análisis» del M1 Express, reentrega de Fontana con un resultado aprobado (C3b) y «volver» en F2 y F3.
- Copia congelada de lo aprobado y compuerta de motores (H38).
- **Historial unificado** (`lib/versionado/`): 12 rutas escriben versiones con autor y fecha; lector `GET …/historial` y panel «Historial» (F1, F2 y F3); «volver» para el M1 de F2 y para los resultados de F3 (C1a a C4c, 2c).
- Avisos de cambio (PIP, territorio, XPCTO, origen PESTEL) en varios puntos (H64; `detectPipStaleness`).
- Guard `revision.n` capturado antes del modelo y comparado dentro de la transacción (H-V48; `VER-08`).

### 4.4 Divergencias declaradas respecto de la regla

Lo que hoy **viola** la regla (bloquea, sobrescribe en silencio o no avisa lo que debería), según 4.6:

1. **Reentrega de Fontana a F3** (filas 6 y 20): ya no sobrescribe en silencio, pero **no avisa** que síntesis, veredicto y Reporte F3 quedan basados en el resultado anterior.
2. **`canal3/vincular` con un `resultadoId` ya existente** (fila 21): pisa un resultado aprobado **sin preguntar**; solo ocurre llamando a la API, porque la pantalla siempre crea un id nuevo.
3. **`resultados/aprobar`** (fila 22): sin guard del Reporte F3; la API acepta aprobar o retirar y cambia el tablero vivo mientras el DIE es una foto fija.
4. **Aprobar el M1** (fila 2): descarta el borrador y las aprobaciones de motores **sin preguntar antes** (deja copia y constancia: la decisión llega después, no antes).
5. **`m1-edit`** (fila 1): edita el M1 sin crear versión (H-V34).
6. **Contenciones provisionales** (filas 9, 10, 15): el 409 `fase_cerrada` y los bloqueos por Reporte F3 se retiran cuando exista el mecanismo de reapertura.
7. **No existe reapertura de fase** (H-V27), el chat degrada una fase cerrada a «en curso» (H-V36) y no está decidido qué hacer con `fasesCompletadas` y `faseActual` (H-V39).
8. **Regenerar síntesis o veredicto** (filas 11 y 12): no hay camino de regenerar con decisión (H-V91); tras «volver» o una reentrega, la síntesis queda desfasada sin remedio en pantalla.
9. **Ninguna fase marca derivados por huella de origen**, salvo los avisos de PIP, territorio y origen PESTEL (R1 sin construir: 4.8, apéndice).

### 4.5 Decisiones de Raúl y lo que sigue abierto

| # | Tema | Decisión de Raúl (2026-11-15) | Consecuencia de diseño |
|---|---|---|---|
| 1 | Regeneración con modelo | Una regeneración con IA es R2 por defecto (cuesta crédito y cambia contenido). **R1 también puede requerir IA**: es una regeneración automática con aviso, pero **siempre la autoriza la persona** y **nace de la revisión que el sistema hace tras la actualización**. | Orden: cambio → **revisión de impacto del sistema** (sin modelo) → si procede, **propuesta de regenerar** → **autorización** → regeneración → aviso de lo que cambió. Nunca se regenera sin autorización. |
| 2 | Granularidad de la «revisión» | **Completa.** Cada fase se compone de artefactos; cualquier ajuste exige revisar el impacto en **todos los artefactos de la fase**. | Una versión por fase, con el estado de cada artefacto dentro de ella. La revisión de impacto es una función pura (barata) sobre la fase completa. *(Code propone detectar por ítem con id estable: no choca; se versiona la fase y se detecta por ítem.)* |
| 3 | Edición manual de lo generado | **Prevalece lo editado por la persona**, y el versionado queda registrado. | Si cambia el origen, lo editado no se toca; se avisa (R2) y la versión anterior sigue disponible. |
| 4 | Reaprobación | El **impacto lo valora y calcula el sistema**; lo aprobado cambia según la naturaleza y el tipo del ajuste. | No hay una regla fija de «cuánto se reaprueba». Hace falta una **clasificación de tipos de cambio** (abierto 4.5.b). |
| 5 | Dependencias entre apps | Si el sistema determina el **impacto total**, basta **un aviso por dependencia**; si conviene más control, **una cadena de avisos**. | *Propuesta de criterio (Claude, por validar):* **aviso consolidado por defecto**; **cadena solo cuando una app intermedia tenga decisiones propias de la persona** (R2). |

**Decisión posterior (2026-12-31).** Solo la persona dueña puede eliminar definitivamente los documentos del proyecto mientras no exista la versión colaborativa (regla 1.2.11).

**Abierto (por decidir):**
- **4.5.a Autorización de regeneración.** ¿Se autoriza cada vez, o se puede dar una autorización permanente por proyecto para ciertos tipos de regeneración (R1)? La decisión 1 dice «siempre autorizada»; falta confirmar que no admite una autorización permanente.
- **4.5.b Clasificación de tipos de cambio** (decisión 4): qué tipos existen y qué efecto tiene cada uno sobre lo aprobado. Con la matriz de 4.6 ya hay base para proponerla.
- **4.5.c Cuánto historial se conserva** al volver atrás varias veces. Hoy: tope de 10 versiones por nombre de documento y poda del historial con retención declarada (`lib/versionado/retencion`); falta decidir el tope por fase (restricción de tamaño de documento de H13).

### 4.6 Matriz de propagación a hoy

*Madurez: sólido (lectura de código en `39706f4`). **Clase:** R1, R2 o R3 según 4.2; «Bloqueo» = contención provisional. **¿Viola?** compara con la regla. **Cambió** = frente a lo que decía la v1 (4.3, 4.4 y 6.1), porque el diagnóstico original del 2026-11-14 (13 casos) no quedó escrito en el repositorio; los 13 casos son los del encargo a Code (filas 1 a 13).*

**Hechos que valen para varias filas.** F4 a F9 no leen nada de F2 ni de F3 y no tienen estado que invalidar (n/a en toda la matriz). El Reporte F2 es `phases.exploracion.dvs`; el DIE o Reporte F3 es una foto fija de síntesis, tablero y veredicto: ninguna ruta los marca «desactualizado», se protegen **bloqueando** (409 `reemplazo_bloqueado`).

| # | Caso | Qué ocurre hoy | Clase | ¿Viola? | Cambió desde nov. |
|---|---|---|---|---|---|
| 1 | Editar el M1 de F2 (`m1-edit`) | Solo con M1 sin aprobar y Express; si no, 409. No toca motores ni dvs | R1 | Parcial: no crea versión (H-V34) | No |
| 2 | Aprobar o reaprobar el M1 | Si el contenido cambió, descarta borrador y aprobaciones de motores; deja versión y copia recuperable; no pide decisión antes | R2 | Parcial: la decisión llega después | Sí: versión y copia (`0d3eca4`, `e66ec4b`) y «volver» (`f23fc0d`) |
| 3 | Reabrir el M1 (`m1-reopen`) | Candado H15 siempre; no descarta nada (borrador y aprobaciones «en pausa»); deja versión `reapertura` | R2 | No | Sí: registra historial (`0d3eca4`) |
| 4 | Análisis PESTEL nuevo en Centinela | F2 solo avisa (`version_nueva`); importar el nuevo pasa por candado H15 y gate de origen | R1 + R2 | No | Se añadió historial al importar |
| 5 | Ajustar o aprobar un análisis en Centinela | `adjust` retira la aprobación con constancia de un nivel; F2 avisa «ajustes sin reflejar» | R1 | No (sin historial unificado: H-V30) | No |
| 6 | Reentrega de Fontana a F3 (`canal1/entregar`) | Resultado aprobado: 409 con líneas y huella; confirmar retira la aprobación y deja la versión. No marca síntesis, veredicto ni DIE | R2 | **Sí, parcial:** no avisa de lo derivado (H-V93) | **Sí:** antes sobrescribía en silencio; desde C3b (`db57881`) no; 7b-7 (`901c3a4`) arregló el 500 |
| 7 | Cambio de territorio del proyecto | El PATCH no calcula impacto; F2 avisa solo si el M1 es Express; Canal 3 avisa y ofrece «Revisar»; el resto de F3: nada | R1 | Parcial: sin aviso para el M1 de Centinela ni para F3 salvo Canal 3 | No |
| 8 | Cambio del XPCTO de F1 | F2 avisa «XPCTO modificado»; el M1 de Centinela nunca se marca; no bloquea | R1 | No | No |
| 9 | Edición manual de un análisis finalizado (`finalize-dvs`) | Diff de ids: si se quitan preguntas o actores que F3 usa, 409 con líneas y huella; con Reporte F3 y ids eliminados, 409 `reemplazo_bloqueado`; con ids conservados sigue permitido | R2 / borde R3 | **Sí, parcial:** bloquea (provisional) y la edición que conserva ids no avisa al Reporte F3 | No |
| 10 | Reemplazo del `dvs` (`generate-dvs`) | Siempre 409 de confirmación con líneas y huella si hay dvs; con Reporte F3 o veredicto aprobado, bloqueado | R2 + bloqueo | **Sí:** el bloqueo contradice 1.2.4 (H-V42, H-V46) | No |
| 11 | Regenerar la síntesis (M3) | Existente → 409 `f3_ya_existe`; con Reporte o veredicto aprobado, bloqueado; guard `revision.n`. La pantalla no ofrece regenerar | Bloqueo | **Sí (borde):** sin camino de regenerar con decisión (H-V91) | Guard H-V48 (`6b84b09`) |
| 12 | Regenerar el veredicto (M4) | Igual que la síntesis; `veredicto/aprobar` aprueba una sola vez | Bloqueo | Igual que 11 | Igual que 11 |
| 13 | Regenerar o sincronizar el tablero; cambio del PIP | `tareas/generar` pide `confirmar` (booleano, sin huella) si hay avance; `sincronizar` es manual tras el banner «El PIP cambió…» | R1 aviso + R2 manual | Parcial: `confirmar` sin huella | No |
| 14 | «Volver» en F2 (`f2/m1/volver`) | Pregunta 409 con líneas y huella; el M1 vuelve sin aprobar, borra borrador y generación; deja `dvs` intacto. Con F2 cerrada no se puede volver (H-V103) | R2 | No (límite: fase cerrada) | Nuevo: `f23fc0d`, `ddac3f4`, `e6aff56` |
| 15 | «Volver» en F3 (`resultados/volver`) | Solo `f3Resultado`: restaura contenido, retira la aprobación, reinicia asignaciones. Bloquea con Reporte F3 o veredicto aprobado; no marca síntesis ni veredicto | R2 + bloqueo | Parcial (H-V91) | Nuevo: `aa37af2`, `c57d004`, `3c5685e` |
| 16 | `import-pestel` | Candado H15 + gate de origen (razones y huella); versión y copia de motores; idempotente; fase cerrada → 409 | R2 | No | Historial y candado de origen (`9277af2`); la ruta ya existía |
| 17 | `link-moddulo` | Igual que 16, más la rama «sin análisis» | R2 | No (pendiente H-V122 a y b) | `2a98177`, `6ae877f` |
| 18 | `unlink-pestel` | Confirmación H15 siempre; borra M1, borrador y aprobaciones; deja versión y copia de motores; el `dvs` queda sin su M1 de origen | R2 | Parcial: el `dvs` queda huérfano y no se avisa en el Reporte | `0084b73`, `e66ec4b` |
| 19 | `generate-m1-express` con aprobación vigente | Candado H15 + autorización de IA + versión `regeneracion_ia`; descarta M1, borrador y aprobaciones con copia | R2 | No | `d4a6357` |
| 20 | Reentrega de Fontana tras C3b | Ver fila 6 | R2 | Ver fila 6 | `db57881` |
| 21 | `canal3/vincular` con `resultadoId` ya existente | Registra la reentrega y el estado previo; **no pide confirmación** aunque el resultado esté aprobado | Borde R3 | **Sí (solo por API)** | `7283d82`, `dd43544` |
| 22 | Aprobar o retirar la aprobación de un resultado | Resultado y tablero en una transacción, con versión; **sin guard del Reporte F3** (H-V46, H-V93) | R1 | **Sí (borde)** | `7283d82`, `820fcfc` |
| 23 | Cerrar una fase (`complete-phase`) | Compuerta de F2; re-cierre idempotente; registra el cierre en el historial. El chat degrada una fase cerrada (H-V36); F4 a F9 se pueden cerrar sin lógica | R2 | **Sí:** sin reapertura (H-V27) | `3224b2e`, `09c86c9` |

### 4.7 Versionado y reapertura a hoy

**Artefactos con historial unificado.** `f2M1` (el análisis M1 con su origen y fecha de generación), `f2Motores` (copia puntual del borrador de motores que se destruye), `f3Resultado:{resultadoId}`, `f3Asignacion:{asignacionId}` y `cierre:{fase}` (las nueve fases con la misma función). Escriben: `m1-approve`, `m1-reopen`, `unlink-pestel`, `import-pestel`, `link-moddulo`, `generate-m1-express`, `m1/volver`, `canal1/entregar`, `canal3/vincular`, `resultados/aprobar`, `resultados/volver` y `complete-phase`.

**Sin historial unificado.** El contenido de F1 (solo queda el cierre; H-V99), el análisis finalizado `dvs` (solo una copia sin lector), el borrador `draftDVS` y las aprobaciones de motores, la síntesis, el veredicto, el DIE o Reporte F3, `f3TareasPIP`, el RDA, y las rutas `m1-edit`, `approve-motor`, `save-draft`, `finalize-dvs`, `sintesis/generar`, `veredicto/*` y `tareas/*`. Los análisis de PESTEL tienen un solo nivel de constancia y las sesiones de Fontana ninguno.

**Qué cubre «volver».**
- **F3:** solo el contenido de un `f3Resultado` (retira la aprobación y reinicia sus asignaciones). No restaura asignaciones (H-V49), síntesis, veredicto, tablero ni DIE.
- **F2:** solo el M1 (tipo, mapa, ediciones y vínculo con su origen), que queda sin aprobar; opcionalmente recupera la copia de motores. No toca el `dvs`, `m1.finalizacion` ni `xpctoSnapshotAtGeneration` (H-V106); no funciona con la fase cerrada.
- **F1:** no existe «volver» (H-V99).

**Dos mecanismos antiguos que no se unificaron.** `dvsVersiones` sigue en uso sin lector (lo escribe `reemplazarDVSConVersion` desde `finalize-dvs` y `generate-dvs`; H-V28, H-V30). `lib/moddulo/changelog.ts` sigue sin ningún llamador. Coexisten con el historial unificado.

**Reapertura de una fase cerrada.** *Existe:* `m1-reopen` (reabre la **revisión del M1**, no la fase), `complete-phase` idempotente y el estado «cerrada» listo para registrar una reapertura (motivo reservado `reapertura_fase`). *Falta:* la ruta que reabre la fase (H-V27), que el chat deje de degradarla (H-V36) y decidir el destino de `fasesCompletadas` y `faseActual` (H-V39).

**409 `fase_cerrada`.** Solo mira la **Fase 2** y lo devuelven nueve rutas: `m1-approve`, `m1-reopen`, `m1-edit`, `m1/volver`, `generate-m1-express`, `import-pestel`, `unlink-pestel`, `link-moddulo` y la creación de proyecto PESTEL. No lo usan `generate-dvs`, `finalize-dvs`, `approve-motor`, `save-draft` ni ninguna ruta de F3.

**Fases F4 a F9.** Siguen siendo páginas de 18 líneas «Módulo en construcción»: sin rutas propias y sin tipos de datos. Solo existen los prompts de chat por fase (`lib/ai/phases/prompts.ts`), y el chat se monta únicamente en F1, F2 y F3.

### 4.8 Orden de etapas y su estado

*Madurez: por validar. El orden de cinco etapas del 2026-11-14 no quedó escrito en el repositorio; esta tabla es una **reconstrucción** hecha por Code a partir de la v1 y de los cortes construidos. **Raúl debe cotejarla** con lo que recuerde del original.*

| Etapa | Contenido | Estado a `39706f4` | Cortes que la cubren |
|---|---|---|---|
| 1 | **Historial unificado y autoría** (núcleo, adopción por ruta) | **Parcial.** Núcleo y 12 escritores hechos. Faltan `m1-edit`, `approve-motor`, `save-draft`, `finalize-dvs` y, en F3, `veredicto/aprobar`, síntesis, veredicto, `tareas/*` y `confirm`; `veredicto/aprobar`, motores y `dvs` aprueban sin autor ni fecha | C1a, C3a-1, C3a-2, C3a-2b, C1b-1 a C1b-3b, C4c-0a, C4c-0b |
| 2 | **Lector y panel «Historial»** (solo lectura) | **Hecha** (F1, F2, F3; nombre de usuario de la sesión) | C4a-1, C4a-2a, C4a-2b, 2c-1 a 2c-2c, H-V120 |
| 3 | **«Volver» a una versión anterior** | **Parcial:** F3 (solo resultados) y F2 (solo M1); faltan F1, `dvs`, síntesis, veredicto, DIE y tablero | C4b-0 a C4b-2b, C4c-1 a C4c-2b |
| 4 | **Confirmación de impacto sin bloquear** (candado H15 con huella) | **Parcial.** Falta la reentrega con Reporte F3 (H-V93), `canal3/vincular` por API, el guard de `resultados/aprobar` y `tareas/generar` con huella | M8, C3b, C4b, C4c |
| 5 | **Reapertura de fases cerradas y retiro de las contenciones** | **No empezada** (H-V27, H-V36 y H-V39 abiertos) | — |
| Apéndice | Marca «desactualizado» por huella de origen de F2 a F9 (R1) | **No empezada** | — |

---

## 5. Estructura de una app (app shell)

*Madurez: sólido para lo construido en Fontana; el **modelo general** (pestañas, lienzo, chat y «Ver razonamiento») es **decisión de Raúl** (2026-11-15) y del principio 2; **por validar** la reutilización técnica (no se ha probado en una segunda app). Fuente: escaneo de Code del 2026-11-14.*

### 5.1 Lo que tiene Fontana

Máquina de estados de la página (cargando, hub, wizard, sesión, errores) → encabezado y botones de destino → espacio de trabajo con **pestañas** (Lienzo, Indicadores, Reporte) → panel responsivo → **chat conversacional** (panel, burbuja, markdown) con asistente dedicado → **lienzo (canvas)** donde se muestran resultados, gráficas, documentos y respuestas del chat. Hooks: flujo de streaming del chat y dictado por voz. 29 rutas bajo `app/api/fontana/` en el escaneo (21 en el recuento de 2026-12-31, ver 2.3); las herramientas del agente consumen esas mismas rutas.

### 5.2 Genérico y particular

| Pieza | Veredicto |
|---|---|
| Pestañas, panel responsivo, exportar a imagen, vista de metodología, markdown, dictado por voz, errores de carga, sesión pendiente | genérico tal cual |
| Panel y burbuja de chat | casi genérico (acoplados al tipo de mensaje y a textos fijos) |
| Flujo de streaming en el cliente | mixto (endpoint y callbacks fijos) |
| Bucle de agente con herramientas, streaming SSE, guardado del turno y estado «interrumpido» | genérico, hoy entrelazado con 7 guards de dominio |
| Herramientas, prompt del sistema, constructor de tarjetas, guards con expresiones regulares, niveles comparados, modales territoriales, notas del catálogo | particular de Fontana (no extraer) |

### 5.3 Parámetros que una app nueva tendría que poder definir

- **Interfaz:** nombre, título, subtítulo, gradiente y textos; lista de pestañas (**al menos una con la vista por defecto**) y mapa pestaña → vista; registro de eventos SSE → manejadores; **botón «Ver razonamiento»** (principio 2).
- **Servidor:** modelo, `max_tokens`, razonamiento, máximo de iteraciones, prompt del sistema (en función del contexto), herramientas y su ejecutor, carga de sesión y guards (detecta + aviso), y el contrato de **autorización de IA** (`INT-27`).
- **Lienzo:** unión de tipos de elemento, constructores, deduplicación y alta de elementos.
- **Adjuntos:** límites y extractor; hoy la lectura segura compartida (sección 9).

### 5.4 Duplicación detectada (candidata a unificar)

El escaneo de 2026-11-14 encontró **3 lectores de SSE**, **3 renderizadores de markdown** y **3 dialectos de eventos** (Fontana, chat de Moddulo y panel de asesor), y que el chat de Moddulo carecía de buffer de línea y de manejo de fallo a mitad de respuesta. Candidatos: `leerSSE(res, onEvento)` con buffer; eventos comunes `text`, `done` y `error`; un mensaje de chat genérico; un núcleo de servidor `ejecutarTurnoAgente`; y alinear la persistencia de Moddulo con H12. No unificar los guards de dominio ni la verificación del formulario con datos extraídos.

*Estado a hoy: **sin re-verificar**. Code lista ahora `app/components/shared/chat/*` (`useChatStream`, `ChatBubble`, `ChatPanel`) como componentes compartidos (sección 9), pero no se comprobó en esta ronda cuántos lectores de SSE quedan. Se verifica antes de la ronda 5.*

### 5.5 Modelo general y ajuste por app

**Modelo general (decisión de Raúl, 2026-11-15).** Todas las apps, como mínimo, tienen:
1. **Pestañas:** al menos una que muestra la **vista por defecto**; en su momento se evalúa si la app requiere otra por defecto.
2. **Lienzo (canvas):** muestra documentos o resultados derivados de las consultas de la persona, presentados de forma profesional.
3. **Chat conversacional:** donde la persona interactúa con el asistente de IA y afina lo que quiere consultar.

A esos tres se suma, por el **principio 2** (texto oficial, 1.1), el botón **«Ver razonamiento»**, obligatorio en Sefix-AI y en todas las apps futuras.

Dependiendo de la naturaleza de cada app se evalúa si el diseño se mantiene o requiere ajuste. **Qué cambia entre arquetipos** *(propuesta de Claude, por evaluar app por app; no es decisión)*: lo que cambia no es el modelo sino **qué muestra la pestaña por defecto** y **qué produce el lienzo**.

| Arquetipo | Pestaña(s) por defecto (qué muestran) | Lienzo | Qué hay que evaluar |
|---|---|---|---|
| Datos y documentos con chat y lienzo | los datos o documentos de la sesión, indicadores, reporte (como Fontana) | resultados, gráficas, documentos | nada: es el diseño de origen |
| Monitoreo continuo con alertas | la información de monitoreo por defecto (tablero, alertas, histórico) | resultados procesados por el sistema | cómo el chat afina objetivos y frecuencia de cada consulta; lógica de Pestel detrás |
| Análisis de texto y medios | el corpus y sus indicadores | análisis y citas | tope y tamaño del corpus |
| Instrumentos de campo y captura | el instrumento y las respuestas capturadas | resultados procesados de la captura | dónde vive la captura (¿una pestaña?) y qué hace el chat con ella |
| Diagnóstico interno con formularios | los formularios y su avance | diagnóstico y reporte | cómo conviven el formulario y el chat |
| Segmentación y mapeo | las entradas de otras apps y los segmentos | mapas y segmentos | huella de origen de lo que recibe |

La duplicación de 5.4 se resuelve **antes** de la segunda app, porque la segunda app y todas las demás usan este modelo.

### 5.6 Condición para reutilizar

Separar lo genérico de lo particular **dirigido por este documento** y justo antes de la primera app nueva que lo use; no de forma especulativa. Antes, actualizar `agente-conversacional.md`, que estaba desfasado en el escaneo de 2026-11-14 (no recogía H12, los 7 guards, el reporte asíncrono ni la deduplicación y el borrado suave del lienzo); sin re-verificar a hoy.

---

## 6. Contrato de integración app ↔ fase de Moddulo

*Madurez: **propuesto** (borrador de Code a partir de PESTEL ↔ F2 y Fontana ↔ F3, ajustado por Claude). El caso PESTEL ↔ F2 es sólido; Fontana ↔ F3 es el adoptante piloto que lo pondrá a prueba. La cláusula nueva C6 (exportaciones y autorización de IA) es **propuesta de esta v2**, por decidir (6.4).*

Qué debe cumplir **cualquier app** que entregue resultados a una fase:

**C1. Identidad y vínculo**
1. El contrato se declara en **un solo lugar** (técnica, fase, módulos, mecanismo y esquema del payload; hoy `APP_TO_F3_CONTRACTS` en `types/f3.types.ts`, con solo T10 poblado).
2. **Ids estables de origen y de destino** guardados en el resultado (por ejemplo `sesionId` y `pipItemId`), no solo un marcador unidireccional.
3. **Vínculo único y transaccional**: entrega, marcador y tablero en una sola transacción.

**C2. Integridad y versión**
4. **Huella versionada** del contenido que la fase consume, con regla explícita de «qué cuenta» y número de versión.
5. `verificarOrigen` con estados que distinguen «cambió» de «no verificable»; nunca «cambió» sin base.
6. **Copia congelada** de lo aprobado. Una reentrega crea una **versión nueva** (la anterior se conserva y la persona puede **volver a ella**, regla 1.2.6) y **nunca sobrescribe en silencio**; cada versión guarda junto su contenido, sus aprobaciones y la huella de sus insumos.

**C3. Decisión humana**
7. **Atribución** (quién y cuándo) al entregar y al aprobar.
8. **Nota de aprobación** cuando el origen no cumple el umbral; va como hermana del payload y fuera de los prompts.
9. Los **ajustes humanos viajan** con el payload y se detecta «ajustes que la fase aún no refleja».
10. Declarar **qué entra a los prompts de los motores** y qué es solo para revisión humana.

**C4. Propagación (regla de la sección 4)**
11. **Gate de origen que confirma y no bloquea:** razones más una huella opaca, validada dentro de la transacción.
12. **Candado de confirmación de impacto (H15)** para reemplazos y reentregas, atado a la huella del impacto, antes y dentro de la transacción.
13. **Compuerta de motores:** solo lo aprobado y vigente; releer dentro de la transacción y comparar huella.
14. **Staleness por dependencia** (PIP, territorio, origen) con banner y revisión manual, sin falsos positivos.
15. El impacto de **reemplazar el análisis padre** incluye los resultados de la app (aprobados o no) y las sesiones colgadas.
16. **Fase cerrada: no bloquea; reabre.** *(Ajuste de Claude: el borrador de Code proponía «mismo 409 en entrega, aprobación y vinculación», que contradice la regla 1.2.4.)*

**C5. Operación**
17. **Códigos de respuesta homogéneos** (400, 401, 403, 404, 409, 422) con `error` estable; el 409 de confirmación lleva la huella.
18. **Pruebas de atomicidad** por cada escritura múltiple.
19. Política de **artefactos huérfanos** en Storage y de los enlaces ligados a una versión (por ejemplo `reporteInterpretativoUrl`).

**C6. Exportaciones y autorización de IA** *(nueva en la v2; propuesta)*
20. **Ningún documento se descarga ni se entrega a otra fase sin aprobación con autor y fecha** (principio 4), y **lo decide el servidor**, no solo la pantalla.
21. **El archivo exportado declara su procedencia y su aprobación** (quién aprobó y cuándo; si es borrador, lo dice) (H51).
22. **Toda llamada al modelo de la app pasa por la autorización explícita** (`INT-27`, 409 `requiere_autorizacion_ia`).

### 6.1 Dónde está cada caso hoy (`39706f4`)

*Madurez: sólido (Code, solo lectura del código, con commits). `APP_TO_F3_CONTRACTS` sigue con solo `T10` poblado (`types/f3.types.ts:70`); lo consumen `project.ts`, `knowledge-injector.ts` y `f3TareasGenerator.ts` para decidir «disponible» o «próximamente».*

| Capacidad (cláusula) | PESTEL ↔ F2 | Fontana ↔ F3 | Evidencia |
|---|---|---|---|
| Vínculo único y transaccional (3) | **Sí** (`vinculoUnico.ts`; pendiente en un solo documento) | **Sí, mejor que en nov.:** `vincular-moddulo`, `entregar` y `canal3/vincular` van en una transacción cada una (`901c3a4`) | `901c3a4` |
| Contrato declarado en un solo lugar (1) | n/a (PESTEL no es técnica de F3) | Sí, pero con una sola técnica (T10) | `types/f3.types.ts:70` |
| Huella versionada y `verificarOrigen` (4, 5) | **Sí** (v1 y v2; estados `igual`, `cambio_contenido`, `cambio_nota`, `version_nueva`, `no_verificable`) | **No** | `verificarOrigen.ts` |
| Gate de origen que confirma con huella (11) | **Sí** (`candadoOrigen.ts`) | **No:** Canal 3 devuelve 422 con booleanos; Canal 1 no tiene gate | `canal3/vincular/route.ts` |
| Nota de aprobación (8) | **Sí** | **No** | `notaAprobacion.ts` |
| Ajustes humanos que viajan (9) | **Sí** | Parcial (implícito en el `.md` y el `.json`) | `ajustesSinReflejar.ts` |
| Qué entra a los prompts (10) | **Sí** | Parcial (M3 serializa el documento completo; el sello vive solo en la versión) | `route.m3.test.ts` |
| Candado H15 con huella (12) | **Sí** (unlink, import, link, reopen, generate-m1-express, «volver») | Parcial: `entregar` con aprobado **sí** (C3b); `tareas/generar` con `confirmar` booleano; `canal3/vincular` **no** | `impactoReentrega.ts` |
| Copia congelada y versión nueva (6) | **Sí** | Parcial: la reentrega crea versión y se puede «volver» (solo resultados); no hay copia congelada del reporte entregado | `cb1c1f8`, `c57d004` |
| Compuerta de motores (13) | **Sí** | Parcial (filtra aprobado; no compara huella) | `compuertaM1.ts` |
| Atribución (7) | **Sí** | **Sí desde el historial** (`entregar`, `aprobar`, `vincular`); falta en `veredicto/aprobar` | `cb1c1f8`, `7283d82` |
| Staleness (14) | Origen, territorio (solo Express), XPCTO | Territorio solo en Canal 3; PIP sí; nada de síntesis, veredicto o Reporte F3 ante una reentrega | `avisoOrigen.ts`, `detectPipStaleness` |
| Impacto de reemplazar el padre (15) | **Sí** (`calcularImpactoReemplazoDVS`) | Sí para el padre (dvs) | `impactoReemplazoDVS.ts` |
| Fase cerrada no bloquea (16) | **No:** 409 provisional | No bloquea entregas ni aprobaciones de F3 (solo los generadores) | `faseCerrada.ts` |
| Códigos homogéneos (17) | Sí | Sí | `respuestaCandado.ts` |
| Pruebas de atomicidad (18) | Sí | Sí (`route.atomicidad.test.ts` en `entregar`, `vincular`, `aprobar`) | 7b-1 a 7b-7 |
| Huérfanos de Storage (19) | Sí (purga de papelera) | Parcial: el archivo ya subido queda huérfano si se cancela el 409 de C3b; `reporteInterpretativoUrl` sin política | límite declarado (C3b) |
| Autorización de IA (22) | Sí en `generate-m1-express` | **No** (H-V139) | 8.4 |

**Cláusulas que faltan hoy.** Fontana ↔ F3 no cumple 4 y 5 (huella versionada y `verificarOrigen`), 8 (nota de aprobación), 11 (gate con huella en Canal 3), 12 completa (`canal3/vincular`, `tareas/generar`) ni 22. Ninguno de los dos casos cumple 16 (siguen los bloqueos) ni 20 y 21 (6.2).

### 6.2 Exportaciones y descargas (principio 4)

*Madurez: sólido (Code, `39706f4`). **Hallazgo central: ninguna descarga, exportación ni entrega exige hoy `aprobado_por_usuario: true` con firma y fecha.** Solo `resultados/aprobar` y `m1-approve` guardan autor y fecha de la aprobación; `veredicto/aprobar` guarda un booleano. Todas las descargas se generan en el navegador (`lib/shared/reportExport.ts`) y **las decide siempre la pantalla**. El pie de los PDF y DOCX solo lleva marca y etiqueta de variante: no declara procedencia ni aprobación (salvo la línea de trazabilidad del Reporte F2).*

| Superficie | Dónde | ¿Exige aprobación con autor y fecha? | ¿El archivo declara procedencia y aprobación? | ¿Quién decide? | Hueco |
|---|---|---|---|---|---|
| F1: reporte, chat y XPCTO | `PhaseDownloadMenu.tsx` | No (puede ser borrador) | No | Pantalla | Sí |
| **Reporte F2** y Análisis PESTEL de F2 | `exploracion/page.tsx`; `reportFormatters.ts` | No: descarga **también el borrador** | **Parcial:** línea de trazabilidad con fecha, **sin autor**, solo si es de la aprobación vigente; el borrador no lleva nada | Pantalla | Sí |
| **Reporte F3** | `investigacion/page.tsx`; `formatF3Report` | No: se descarga con tareas, **sin veredicto aprobado** | No: imprime el veredicto sin decir si está aprobado | Pantalla | Sí |
| Informes de PESTEL (copiar, PDF, DOCX) | `informes/page.tsx`; `exportUtils.ts` | No: un análisis sin aprobar también genera y descarga | No | Pantalla | Sí |
| «Exportar Matriz PESTEL» | `centinela/pestel/export` | n/a | n/a | n/a | Es un placeholder |
| Fontana: reporte de sesión (PDF, DOCX) | `FontanaReportePanel.tsx` | No: el reporte no tiene aprobación | No | Pantalla | Sí |
| Fontana: tarjeta del lienzo (PDF, PNG, JPG) | `FontanaCanvasItemCard.tsx` | No | No | Pantalla | Sí |
| Fontana: CSV de listados | `FontanaMunicipiosModal.tsx` | No | No | Pantalla | Dato público, riesgo bajo |
| Fontana: notas metodológicas (PDF) | `MethodologyDocView.tsx` | n/a (documento fijo) | Etiqueta de la app | Pantalla | No aplica |
| **`canal1/entregar`** (entrega a F3) | `canal1/entregar/route.ts` | No exige aprobar el reporte: lo gatea solo la pantalla (`reporteListo`) | Guarda quién y cuándo entregó | **Pantalla** decide `reporteListo`; servidor, el candado | Sí: el reporte entregado nunca fue aprobado por la persona |
| **`canal3/vincular`** | `canal3/vincular/route.ts` | No | Versión con `por` | Servidor valida compatibilidad | Sin confirmación al reemplazar un aprobado (fila 21 de 4.6) |
| `resultados/aprobar` | `resultados/aprobar/route.ts` | **Sí: es la aprobación** | Solo en el historial | Servidor | Sin guard del Reporte F3 |
| `veredicto/aprobar` | `veredicto/aprobar/route.ts` | Booleano **sin autor ni fecha** | El DIE no declara quién aprobó | Servidor | Sí (H03) |
| `import-pestel`, `link-moddulo` | rutas de F2 y Centinela | No exige aprobado: **confirma** (gate de origen con huella) | Guarda `aprobacionOrigen` y la huella del vínculo | **Servidor** | Cumple «confirmar, no bloquear» |
| `export-to-moddulo` (retirada) | `export-to-moddulo/route.ts` | 410 sin escribir; contador mínimo | n/a | Servidor | Borrado definitivo pendiente de la medición de 30 días |
| Documentos del proyecto | `projects/[id]/documentos/**` | n/a: no hay descarga ni exportación (H-V215) | n/a | Servidor | — |
| Sefix: CSV de tablas | `semanal-tabla/route.ts` | n/a (datos públicos) | No | Servidor y pantalla | Fuera de la regla |

### 6.3 Qué debería cambiar (propuesta, por decidir)

1. Que el **servidor** decida si un documento puede descargarse o entregarse, con la misma función que usa la pantalla para apagar el botón.
2. Que todo archivo exportado lleve una **línea de procedencia y aprobación** (quién, cuándo, de qué análisis, con qué ajustes humanos), generada por la función pura única de `INT-07`.
3. Que `veredicto/aprobar`, la aprobación de motores y el análisis finalizado guarden **autor y fecha** (H03).

### 6.4 Decisión abierta para Raúl

El texto oficial dice que **ningún documento se descarga sin aprobación**, pero la regla 1.2.2 dice que la trazabilidad **nunca bloquea** y hoy se puede descargar un borrador. Opciones: **(a)** bloquear toda descarga sin aprobación; **(b)** permitir descargar un borrador con una **marca visible «Borrador sin aprobar — sin firma»** en el archivo, y bloquear solo la **entrega a otra fase o app**; **(c)** dejar todo como está. *Recomendación de Claude: (b), porque respeta el principio 3 (el sistema propone) y deja constancia, sin impedir que la persona trabaje.* Es decisión de Raúl; se resuelve en la ronda 6.

---

## 7. Checklist para una app nueva

*Madurez: propuesto (sale de los patrones de la sección 3 y del contrato). Responder sí o no a cada punto antes de dar la app por terminada. Los puntos marcados **(v2)** son nuevos respecto de la v1.*

**Datos y guardado**
- ¿Toda escritura confirma el resultado antes de afirmarlo en pantalla («No se pudo CONFIRMAR» si falla)? (H17, H25)
- ¿Las escrituras múltiples son transacciones y validan antes de escribir? (H35, H65)
- ¿Cada recurso tiene un dueño y un vínculo único? (H56)
- ¿Hay tope de tamaño para el estado que crece dentro de un documento? (H13; NF10 de Fontana)
- ¿Los campos que solo un servidor debe fijar están cerrados al cliente (reglas con lista cerrada) y hay guarda estática? (H68)
- **(v2)** Si guarda archivos: ¿las reglas de Storage excluyen la carpeta protegida de la regla amplia y exigen `resource == null` para crear? (`SEG-08`)
- **(v2)** Si elimina algo que no se deshace: ¿se hace en pasos reintentables, con lápida y constancia? (`CIC-07`)

**IA**
- ¿Se lee la razón de parada (`stop_reason`) y se marca como incompleto lo cortado? ¿El stream termina con marca de fin positiva? (H75, H81)
- ¿`maxDuration` y el tope de tokens se contrastaron con el tiempo medido? (H31, H75)
- ¿Lo ausente se dice como ausente y nada se fabrica? ¿Las citas conservan la fuente tal cual? (H47, H73, H74)
- ¿El error del proveedor nunca llega al navegador y el 500 trae un `codigo`? (H45)
- ¿Se mide un cambio de prompt con el modelo real, con tope de costo y criterio de defecto único? (H74, H78)
- **(v2)** ¿Cada llamada al modelo exige la autorización explícita (409 `requiere_autorizacion_ia`) y la guía gratuita solo incluye pasos que el servidor rechaza antes del modelo? (`INT-27`)
- **(v2)** ¿Los topes de insumos rechazan y dicen qué NO se envió al modelo, sin recortar en silencio? (`INT-28`)
- **(v2)** ¿El cuerpo de cada stream de modelo lleva su propio `try/catch`? (`INT-29`)
- **(v2)** Si lee archivos no confiables: ¿se leen en un proceso hijo vigilado y con freno por persona? (`SEG-09`; sección 9)

**Decisión humana y propagación**
- ¿Un resultado que alimenta procesos posteriores tiene aprobación con copia congelada, huella y atribución? (H38, H03)
- ¿Los ajustes humanos viajan a todos los consumidores, incluidos los cálculos derivados? (H63, H82)
- ¿Un cambio aguas arriba se trata con R1, R2 o R3 de la sección 4, sin bloquear ni sobrescribir en silencio?
- ¿Una confirmación de impacto muestra lo que realmente se perdería y valida la huella en el servidor? (H15, H39)
- **(v2)** ¿Todo ajuste o regeneración crea una versión con autor y fecha, y se puede volver a la anterior? (`VER-01`)
- **(v2)** ¿**Ninguna descarga o entrega** sale sin aprobación con autor y fecha (o, si se decide la opción 6.4-b, sin la marca de borrador), decidido por el servidor? ¿El archivo declara su procedencia? (cláusulas 20 y 21)

**Pantalla**
- ¿La pantalla no afirma nada que el servidor no haya confirmado, y el estado que importa (por ejemplo el formato abierto) sobrevive a F5 por la URL, validado contra lo que existe? (H80)
- ¿Los textos citan botones que existen (prueba de nombres)? (H78)
- ¿Contraste AA en claro y oscuro? (H23, H60)
- **(v2)** ¿Quien mira se ve con su `userName`, no con «Tú»? (`DIS-05`)
- **(v2)** ¿Lo que no se deshace usa un diálogo de confirmación propio y accesible (foco en el botón seguro, Tab atrapado, Escape bloqueado mientras la petición está en curso)? (`DIS-09`)
- **(v2)** ¿El texto de una confirmación coincide con lo que de verdad se guarda? (`DIS-08`)
- **(v2)** ¿Existe el botón «Ver razonamiento»? (principio 2)

**Proceso y documentación**
- ¿Caracterización primero, con tres conteos reconciliados (fallan ejecutándose, fallan por módulo nuevo, pasan en ambos)?
- ¿Documentación viva actualizada (`CLAUDE.md`, spec) en el mismo corte?
- ¿Límites declarados en el mensaje de commit y en el documento?
- **(v2)** ¿La fecha del primer renglón del commit coincide con `date +%y-%m-%d`? (`PRO-15`)
- **(v2)** ¿Las siembras de verificación están marcadas `[C4C-PRUEBA]` y piden confirmación tecleada? (`SEG-06`, `SEG-07`)
- **(v2)** ¿Una guía de navegador trae un mecanismo alternativo y no afirma lo que no probó? (lecciones de proceso, bitácora v20 y v21)

**Por arquetipo (además de lo anterior)**
- *Datos y documentos con chat y lienzo:* núcleo de agente con persistencia de turno (H12), «ver razonamiento» decidido (H01), tope de lienzo.
- *Monitoreo continuo:* tarea programada con frecuencia declarada, histórico, alertas con umbral y vigencia del dato (H04); contador o registro de ejecuciones.
- *Análisis de texto y medios:* límites del corpus y de truncado visibles para la persona, citas con fuente y fecha.
- *Instrumentos de campo:* diseño del instrumento versionado, captura con atribución, vínculo con Academy declarado.
- *Diagnóstico con formularios:* guardado explícito, aprobación y versionado.
- *Segmentación y mapeo:* entradas con huella de origen y aviso si cambian.

---

## 8. Brechas conocidas y pendientes

*Madurez: sólido para lo que Code comprobó en `39706f4`; lo demás se marca «sin re-verificar» y conserva el estado del escaneo de 2026-11-14.*

### 8.1 Fontana frente a los patrones

| Patrón | Estado en Fontana | Qué falta | Verificación |
|---|---|---|---|
| Guardado honesto (H25) | parcial | vincular sesión, PATCH de indicadores (muestra `err.message` crudo), crear sesión, botón de entrega a F3, generar reporte | sin re-verificar |
| `stop_reason` (H75, H81) | no | el reporte no la lee y cae a un esqueleto sin marca; el chat la usa solo para control | sin re-verificar |
| Marca de fin positiva | parcial | el cliente no trata un stream sin `done` como interrumpido | sin re-verificar |
| Huella y dependencia aguas arriba (H50, H64, H71) | no | ninguna huella | confirmado en `39706f4` |
| Confirmación de impacto (H15, H39, H70) | **parcial** | `entregar` con resultado aprobado ya confirma con huella (C3b); falta en `canal3/vincular` y `tareas/generar` | actualizado |
| Transacciones (H35) | **mejor** | `entregar` y `canal3/vincular` ya van en una transacción (7b-7); faltan `tareas/aprobar`, PATCH del reporte y borrado de tarjeta | actualizado en parte |
| Tope de tamaño de documento (H13) | no | `canvasItems` embebidos sin tope; adjuntos truncados en silencio | sin re-verificar |
| Autoría y fecha (H03) | **parcial** | `entregar`, `aprobar` y `vincular` guardan `por` y `en` en la versión; falta `veredicto/aprobar` | actualizado |
| Formato abierto sobrevive a F5 (H80) | no | la pestaña y la familia no están en la URL | sin re-verificar |
| Autorización de IA (`INT-27`) | **no** | el chat y el reporte llaman al modelo sin autorización (H-V139) | confirmado en `39706f4` |
| No fabricar, lenguaje determinista, grounding de cifras | sí / parcial | cotejo de cifras en prosa y en el chat | sin re-verificar |

### 8.2 Hallazgos del escaneo de Fontana (NF1 a NF17)

El escaneo de 2026-11-14 dejó 17 hallazgos que Code llamó N1 a N17; la bitácora los cita como **NF1 a NF17** para no confundirlos con los N1 a N14 del diagnóstico de PESTEL (Anexo E). Estado en la bitácora: **NF2** (la reentrega pasaba `undefined` a un `update` y fallaba con 500 después de pisar el resultado) y **NF3** (lo mismo en `canal3/vincular` sin territorio) están **corregidos en 7b-7** (`901c3a4`; se citan como H-N2 y H-N3). Los de mayor peso que siguen abiertos: **NF1, NF5 y NF14** (variantes de H75: respuesta cortada guardada como completa, reporte que puede ser solo el esqueleto, stream cortado sin `done`), **NF4** (bienvenida si falla la carga del historial) y **NF10** (sin tope de tamaño del lienzo). **NF16** y **NF17** son hipótesis de lectura por verificar.

### 8.3 Pendientes de diseño y de producto

**Orden de trabajo acordado por Raúl (2026-12-31).**
1. Antes del Corte 2: actualizar la **bitácora** (v21, hecha), actualizar **este documento** (v2) y construir la **versión para producción** («versión gamma»).
2. **Corte 2:** consumo de documentos en el chat (interruptor «usar / no usar» con efecto, aviso de presupuesto, caché de 1 hora, calibración de tokens con «Autorizo», aviso de costo definitivo sin cifras en dólares).
3. **Corte 3:** Express y PESTEL (cada análisis registra con qué documentos y versiones se hizo; documento nuevo tras aprobar = aviso, nunca bloqueo).
4. **Corte 4:** visión por bloques (escaneos e imágenes; se levanta el tope de 20 páginas).
5. **Corte 5:** F3 y Fontana (resúmenes por bloques al final).
6. **Pendientes derivados** (monitoreo, «Aprobar análisis», territorio, topes de consumo, ronda de seguridad, higiene, autenticación y otros), en el orden que Raúl fijó; el detalle está en «Pendientes y deuda (v21)» de la bitácora.

**Rondas de diseño del documento.**
- **Reapertura y propagación** (Bloques 3 y 4): la regla está fijada (1.2 y 4); falta construirla (4.8, etapa 5) y cerrar lo abierto de 4.5.a a 4.5.c.
- **Ronda 4 (Fontana ↔ F3)** con el contrato de la sección 6, **ronda 5 (shell y agente de Fontana)** y **ronda 6 (revisión contra los nueve principios)**, incluida la decisión de 6.4. Luego la **v3** de este documento.
- **Modelo general de app:** evaluar app por app qué muestra la pestaña por defecto (5.5).
- **Fusión de apps:** postergada por decisión de Raúl.
- **Documento de diseño y layout:** falta definir su alcance.

### 8.4 Qué falta para nivelar Pestel y Fontana con los patrones nuevos

| Patrón | Pestel | Fontana |
|---|---|---|
| Historial unificado (`VER-*`) | no (solo un nivel de constancia) | no (sus entregas a F3 sí) |
| Autorización de IA (`INT-27`) | no; topes de consumo pendientes | no (H-V139) |
| Lectura segura de PDF (`SEG-09`) | no; `upload-source` usa la lectura vieja con visión (H-V145, H-V147) | no; `adjunto` usa la lectura vieja (H-V144, H-V147) |
| Exportación con aprobación (cláusulas 20 y 21) | no (6.2) | no (6.2) |

---

## 9. Componentes compartidos reutilizables a hoy

*Madurez: sólido (Code, solo lectura en `39706f4`). Sirve para decidir **qué reutilizar antes de escribir algo nuevo**. «Acoplamiento» dice qué impediría usarlo tal cual en otra app.*

### 9.1 Genéricos o casi

| Componente | Dónde | Qué es | Acoplamiento |
|---|---|---|---|
| Historial por artefacto | `lib/versionado/` (`tipos`, `serializacion`, `huella`, `retencion`, `tamano`, `lectura`, `registrar`) | Revisiones de fase, eventos, deriva y poda | `serializacion.ts` reexporta de `lib/moddulo/serializacionEstable`; solo `tipos`, `retencion`, `tamano` y `lectura` se pueden importar desde el cliente (`huella` y `registrar` usan `node:crypto` y Admin SDK) |
| Operaciones de documentos en el cliente | `lib/documentos-cliente/` | Cola serial, reductor de operaciones, `ejecutarOperacion`, textos, vista y salida | Ninguno de Moddulo; recibe el adaptador por inyección |
| Pantalla de documentos | `app/components/shared/documentos/` | `ListaDocumentos`, `SubidaDocumentos`, `DialogoConfirmar`, `DialogoSalida`, `useAvisoSalida`, `estilos` | Ninguno de Moddulo; usa clases del diseño del ecosistema |
| Lectura segura de PDF | `lib/moddulo/documentos/pdf/` (`leerPdfAislado`, `ejecutorHijo`, `hijoPdf.mjs`, `nucleoPdf.mjs`, `lecturaCompartida`, `medicion`, `entornoHijo`), `semaforo.ts`, `freno.ts`, `frenoAdmin.ts` | Lectura en proceso hijo vigilado, semáforo y freno por persona | Vive bajo `lib/moddulo/documentos/`; usa constantes de `constantes.ts`; el freno usa la colección `documentosFreno/{uid}` y el rastreo de archivos está atado a dos rutas (`next.config.ts`) |
| Lectores de formatos | `extraerDocx`, `extraerXlsx`, `extraerTexto` (incluye Markdown), `extraerPdf`, `zipSeguro`, `xml`, `detectar`, `ingerir` | Texto desde Word, Excel, Markdown, texto y PDF | Textos de rechazo en español y constantes de `constantes.ts` |
| Autorización de IA | `lib/moddulo/autorizacionIA.ts`, `app/components/shared/ModalAutorizacionIA.tsx` | `CODIGO_REQUIERE_AUTORIZACION_IA`; `autorizaIA(valor)` solo acepta `true` | Los textos viven en `lib/moddulo/textosAutorizacionIA.ts`; hoy solo lo usan rutas de Moddulo |
| Guardado honesto | `lib/moddulo/guardadoHonesto.ts`, `leerRespuestaGuardado.ts`, `respuestaCandado.ts` | Catálogo de acciones con texto por código y decisiones puras | Las acciones de Moddulo, PESTEL y Fontana están mezcladas |
| Exportación | `lib/shared/reportExport.ts`, `app/components/shared/exportElementAsImage.ts` | PDF, DOCX y markdown; usado por Moddulo, PESTEL y Fontana | El pie no declara procedencia (6.2) |
| Piezas de pantalla | `app/components/shared/`: `MethodologyDoc/`, `ErrorCarga`, `SesionPendiente`, `ResponsivePanel`, `Tabs`, `TerritorySelector`, `chat/*` (`useChatStream`, `ChatBubble`, `ChatPanel`) | Shell común (5.2) | Ver 5.4 |
| Geografía | `lib/geo/`, `lib/territorio/origenTerritorio.ts` | Normalización, desambiguación y abreviaturas | — |
| Pruebas de exhaustividad | `lib/moddulo/documentos/textos.test.ts`, `lib/documentos-cliente/textosSubida.test.ts`, `guardadoHonesto.*.test.ts`, `lib/design/tokensColor.test.ts`, `lib/design/contraste.ts` | Una prueba lee el código y exige texto por cada código | Patrón replicable |

### 9.2 Específico de Moddulo (no reutilizable tal cual)

`artefactosF2`, `artefactosF3`, `artefactosCierre`, `restaurarF2`, `restaurarF3`, `leerHistorial`, el panel «Historial» y `VistaVolver*`, `PhaseDownloadMenu`, `RolProyectoContext`, `permisos.ts` y las rutas de `documentos/**` (el recorrido `registrarDocumento.ts` inyecta Firestore y almacén, pero usa `moddulo_projects/{id}` y roles de colaborador).

### 9.3 El mock fiel de Firestore (`PRO-13`, `PRO-14`)

*Archivo: `lib/moddulo/__tests__/fixtures/adminMocks.ts` (`createMockAdminDb`).*

**Qué sabe hacer.** Colecciones, `doc`, `get/set/create/update/delete`, `add`, `where` (`==`, `<`, `<=`, `>`, `>=`, `in`), `orderBy`, `limit`, `startAfter`, `select`, `getAll`, `batch`, `runTransaction` y un almacén de Storage simulado. Opcionales:
- **`rechazarUndefined()`**: lanza el mismo mensaje del SDK real (con la ruta de campo) cuando se escribe `undefined`. Está apagado por defecto porque 3 pruebas existentes fallarían por datos de siembra incompletos (declarado en 7b-7).
- **`atomico(true)`**: las escrituras de una transacción se aplican todo o nada. **`ordenEstricto()`**: rechaza una lectura posterior a una escritura, como Firestore real. También `failUpdateOn`, `failNextBatchCommit`, `estricto()`, `contadores()`, `seed`, `snapshot` y `reset`.
- Una pieza aparte, `semanticaUpdate.ts`, y las siembras `siembraHistorial*.ts` expanden las claves con puntos como Firestore real; solo algunas pruebas la usan.

**Lo que NO hace.** No expande las claves con puntos por sí mismo (guarda la clave literal); no aísla ni reintenta transacciones concurrentes; no modela índices compuestos, reglas de seguridad, `serverTimestamp` real, consistencia de lectura, `after()` ni el almacén real de Storage. Además, cada llamada crea un `vi.fn` que vitest retiene: una prueba con miles de pasos agota la memoria y necesita `NODE_OPTIONS=--max-old-space-size=8192` (H-V193; mejora propuesta, sin construir).

**Qué se compara con el SDK real.** Una sola cosa: el mensaje de `rechazarUndefined` en tres formas (`adminMocks.test.ts`). Todo lo demás está fijado por pruebas del propio mock, con base en la documentación.

**Cómo se declara y se verifica lo que el mock no puede probar.** Cada corte declara su límite («sin emulador, la atomicidad real y el aislamiento no se prueban; el mock modela todo o nada»), y la guía de verificación incluye pasos contra **Firebase real** con siembras `[C4C-PRUEBA]` y confirmación tecleada, y negativos reales (mutaciones) contra el código anterior. No hay verificación local de las reglas de Firestore (solo pruebas estáticas del texto).

---

## Anexo A. Las 35 apps por arquetipo

*Fuente: `Apps_ecosistema_Eskemma.xlsx`. La columna «Arquetipo» es lectura de Claude. La columna «Estado» se añadió en la v2 (construido a `39706f4`, sección 2.3). Nombres vigentes: Sefix-AI (antes «Data-I») y Centinela (antes «Monitor»).*

| Clave | Nombre | App (técnica) | Ubicación | Prioridad | Familia | Arquetipo | Estado | Nota |
|---|---|---|---|---|---|---|---|---|
| T06 | Sefix-AI | Investigación del electorado | Sefix | Alta | Documental | Datos y documentos con chat y lienzo | Por desarrollar | App especializada en datos electorales; vive en una pestaña del dashboard Sefix. Obligatorio el botón «Ver razonamiento» |
| T10 | Fontana | Análisis de datos abiertos | Centinela | Alta | Documental | Datos y documentos con chat y lienzo | Construida |  |
| T29 | Acervo | Inventario de recursos internos | Recursos | Alta | Mixta | Diagnóstico interno con formularios | Por desarrollar |  |
| T21 | Persona | Análisis interno del sujeto P | Recursos | Alta | Mixta | Diagnóstico interno con formularios | Por desarrollar |  |
| T18 | Nexus | Mapeo de actores y grupos de interés  (poder real) | Centinela | Alta | Mixta | Segmentación y mapeo | Por desarrollar |  |
| T34 | Radar | Monitoreo de medios | Centinela | Muy alta | Cuantitativa | Monitoreo continuo con alertas | Por desarrollar |  |
| T35 | Vigía | Seguimiento de autoridades | Centinela | Muy alta | Mixta | Monitoreo continuo con alertas | Por desarrollar |  |
| T03 | Netvox | Encuesta en línea / CAWI | Recursos | Alta | Cuantitativa | Instrumentos de campo y captura de respuestas | Por desarrollar | Vinculado con Academy |
| T26 | Lexis | Análisis documental por tipo de proyecto | Recursos | Alta | Documental | Datos y documentos con chat y lienzo | Por desarrollar |  |
| T12 | Verba | Entrevista en profundidad | Recursos | Alta | Cualitativa | Instrumentos de campo y captura de respuestas | Por desarrollar | Vinculado con Academy |
| T11 | Focus | Grupo focal | Recursos | Alta | Cualitativa | Instrumentos de campo y captura de respuestas | Por desarrollar | Vinculado con Academy |
| T22 | Pestel | Análisis PESTEL profundo | Centinela | Alta | Documental | Monitoreo continuo con alertas | Construida |  |
| T27 | Fiscus | Evaluación de viabilidad financiera | Recursos | Alta | Mixta | Diagnóstico interno con formularios | Por desarrollar |  |
| T07 | Pulso | Monitoreo de métricas digitales | Centinela | Alta | Cuantitativa | Monitoreo continuo con alertas | Por desarrollar |  |
| T17 | Sentio | Análisis de sentimiento en redes | Centinela | Alta | Cualitativa | Monitoreo continuo con alertas | Por desarrollar |  |
| T30 | Panorama | Investigación de medios | Recursos | Media | Mixta | Datos y documentos con chat y lienzo | Por desarrollar |  |
| T32 | Prisma | Análisis de necesidades por segmentos | Centinela | Media | Mixta | Segmentación y mapeo | Por desarrollar |  |
| T31 | Mosaico | Psicografía y segmentación estratégica | Recursos | Media | Mixta | Segmentación y mapeo | Por desarrollar | Recuperar nota de segmentación sociodemográfica y arquetipos de material 05 de Sefix-Ai |
| T33 | Diana | Microsegmentación | Recursos | Media | Mixta | Segmentación y mapeo | Por desarrollar |  |
| T24 | Red | Mapeo de alianzas y multiplicadores | Centinela | Media | Mixta | Segmentación y mapeo | Por desarrollar |  |
| T19 | Cuadrante | FODA participativo | Recursos | Media | Mixta | Diagnóstico interno con formularios | Por desarrollar |  |
| T23 | Prensa | Revisión hemerográfica | Centinela | Media | Documental | Análisis de texto y medios | Por desarrollar |  |
| T08 | Marco | Encuadre mediático | Centinela | Media | Mixta | Análisis de texto y medios | Por desarrollar |  |
| T16 | Trama | Análisis de narrativas mediáticas | Centinela | Media | Mixta | Análisis de texto y medios | Por desarrollar |  |
| T01 | Contacto | Encuesta cara a cara | Recursos | Media | Cuantitativa | Instrumentos de campo y captura de respuestas | Por desarrollar | Vinculado con Academy |
| T02 | Fonos | Encuesta telefónica / CATI | Recursos | Media | Cuantitativa | Instrumentos de campo y captura de respuestas | Por desarrollar | Vinculado con Academy |
| T15 | Glosa | Análisis de discurso político | Centinela | Media | Mixta | Análisis de texto y medios | Por desarrollar |  |
| T20 | Termómetro | Análisis de agenda setting | Centinela | Media | Mixta | Análisis de texto y medios | Por desarrollar |  |
| T13 | Convergencia | Delphi simplificado | Recursos | Media | Cualitativa | Instrumentos de campo y captura de respuestas | Por desarrollar | Vinculado con Academy |
| T25 | Referencias | Benchmarking | Recursos | Media | Mixta | Datos y documentos con chat y lienzo | Por desarrollar |  |
| T05 | Bitácora | Panel de seguimiento transversal | Recursos | Media | Cuantitativa | Instrumentos de campo y captura de respuestas | Por desarrollar |  |
| T09 | Memoria | Registro y conteo de eventos | Recursos | Baja | Cuantitativa | Instrumentos de campo y captura de respuestas | Por desarrollar |  |
| T04 | Votum | Sondeo rápido de salida (Exit Poll) | Recursos | Baja | Cuantitativa | Instrumentos de campo y captura de respuestas | Por desarrollar | Vinculado con Academy |
| T14 | Specto | Observación participante | Recursos | Baja | Cualitativa | Instrumentos de campo y captura de respuestas | Por desarrollar | Vinculado con Academy |
| T28 | Impulso | Investigación acción participativa (IAP) | Recursos | Baja | Mixta | Instrumentos de campo y captura de respuestas | Por desarrollar | Vinculado con Academy |

Resumen: 35 apps; Sefix 1, Centinela 14, Recursos 20; prioridad «muy alta» 2, «alta» 13, «media» 16, «baja» 4; 9 con la nota «Vinculado con Academy». Construidas hoy: Fontana (T10) y Pestel (T22).

---


## Anexo B. Cómo trabajamos (ciclo de desarrollo)

*Madurez: sólido (es el método que cerró H75, H80, la serie del historial unificado y la ingesta de documentos).*

1. **Diagnóstico de solo lectura** (Code) → **plan** → **revisión crítica** (Claude lee el plan o el parche completo) → **construcción** (Code, sin commitear) → **verificación** (Raúl: `verificar.sh` y guía paso a paso en el navegador) → **commit y push** (Raúl) → siguiente corte, con el árbol limpio.
2. **Un commit por tema.** El corte siguiente se construye cuando el anterior ya está commiteado, subido y el árbol limpio.
3. **Caracterización primero** y tres conteos reconciliados con aritmética: fallan ejecutándose, fallan por módulo nuevo, pasan en ambos.
4. **Las afirmaciones de cada parte se contrastan con el código**, también las de Claude; las hipótesis de lectura se marcan como tales hasta ejecutarlas.
5. **Regla de detención:** si cualquier salida difiere de lo esperado, se detiene el paso y se informa; solo siguen los pasos de limpieza.
6. **Mediciones y llamadas con el modelo real:** autorizadas («Autorizo» con letra por bloque de pago), con tope de costo, definición única de defecto en ambas columnas, muestra declarada indicativa y lectura manual de la salida.
7. **Límites declarados** en el mensaje de commit y en la documentación viva (`CLAUDE.md`).
8. **Planes gratuitos:** Vercel Hobby con Fluid compute; ningún servicio nuevo de pago en desarrollo.
9. **Solo Raúl escribe en el repositorio y en `docs/patrones/`; Code nunca commitea.**
10. **Convención del commit:** primer renglón `YY-MM-DD. tipo(scope): …`, en ASCII, de no más de 100 caracteres; el día es el **día real** del commit (se comprueba con `date +%y-%m-%d`); dos líneas finales de coautoría y sesión; nunca `--no-verify`. Reemplazar una versión de un documento de `docs/patrones/` = borrar la anterior y añadir la nueva **en el mismo commit**. Antes de subir se corre `npm run check-docs-freshness`.
11. **Seguridad en las guías:** los scripts imprimen solo números y códigos; solo datos sintéticos y proyectos `[C4C-PRUEBA]`; los scripts que escriben o borran se niegan a correr sin ese nombre, empiezan en simulación y piden bandera y confirmación tecleada.

---

## Anexo C. Historial de este documento

- **v2 (2026-12-31):**
  - Texto oficial de los nueve principios en 1.1 (sustituye el resumen de trabajo) y lectura de dónde está el sistema frente a cada uno (1.1.1).
  - Reglas de producto 8 a 12 (autorización de IA, rechazar sin recortar, `userName`, eliminación solo por la persona dueña, documentos como insumo).
  - Mapa del ecosistema con nombres vigentes (Sefix-AI y Centinela) y lo construido a hoy (2.1 a 2.3).
  - **Catálogo unificado de 93 patrones con clave única** (3): los 59 de la v16, los 13 de la v19, los 8 de la v20 y los 13 de la v21; se añade la categoría Versionado (`VER`).
  - Sección 4 actualizada: matriz de propagación de 23 casos a `39706f4`, versionado y reapertura a hoy, orden de etapas (reconstruido; por cotejar) y divergencias.
  - Sección 6: contrato rehecho a `39706f4`, cláusula nueva C6 (exportaciones y autorización de IA), inventario de exportaciones y decisión abierta 6.4.
  - Checklist ampliado (7), brechas actualizadas (8) y nueva sección 9 de componentes compartidos y mock fiel.
  - Anexos D a G con el significado de cada clave.
- **v1 (2026-11-15):** incorpora las observaciones de Raúl: definición operativa de los nueve principios (1.1, con la redacción oficial pendiente); reglas 1.2.6 (versiones y volver atrás) y 1.2.7 (modelo general de app); corrección sobre Radar y Vigía; sección 5.5 reescrita como modelo general; regeneración como ajuste (4.1); decisiones de Raúl a las cinco preguntas (4.5) y nuevas abiertas; cláusula 6 del contrato con versión y vuelta atrás. Commit `b62a2ea` (con el catálogo de principios).
- **v0 (2026-11-14):** primer borrador a partir de la bitácora v16, del escaneo de Fontana ↔ F3 y del plan de 35 apps; la regla de propagación (sección 4) y el contrato (sección 6) quedan como propuestas por validar.
- **v3 (prevista):** versión de cierre, ajustada con lo que enseñen las rondas 4, 5 y 6.

---

## Anexo D. Claves de versión de la bitácora (v1 a v21)

*La **bitácora de hallazgos candidatos** es el diario de evidencia: cada versión (`v16`, `v20`…) es una foto numerada del archivo completo, que se sustituye por la siguiente en un solo commit. «v16» **no** significa versión de la app ni de este documento: significa «la bitácora tal como quedó el 2026-11-13». Cuando un patrón dice «origen v19», quiere decir «lo registró la bitácora v19».*

| Clave | Fecha | Qué cubre (en palabras sencillas) | Qué aporta a este documento |
|---|---|---|---|
| v1 | 2026-10-02 | Creación: auditoría de los nueve principios y primeros hallazgos H01 a H13 | Los hallazgos fundadores (H01 a H13) |
| v2 | 2026-10-03 | Cierre del Grupo 1 y decisión de criterio: aprobación implícita frente a explícita | Criterio de cuándo se exige aprobación con autoría |
| v3 | 2026-10-07 | Cierre del Grupo 3 (lenguaje) en lo textual; H14 a H19 | Lenguaje de propuesta |
| v4 | 2026-10-08 | Serie de guardado honesto (commits 2 a 4b); H20 a H27 | Regla «la pantalla no afirma lo que el servidor no confirmó» |
| v5 | 2026-10-09 | Ronda de confirmación de impacto (M8 y H-M3); H28 a H31 | Candado de confirmación, bloqueo provisional por Reporte F3 |
| v6 | 2026-10-12 | Cierre de la familia H25 (commits 5a a 6c); H32 a H35 | Escrituras atómicas, validar antes de escribir |
| v7 | 2026-10-14 | Commits 7a y 7b-1 a 7b-4; H36 y H37 | Auditoría del Reporte F3 |
| v8 | 2026-10-14 | Commits 7b-6a y 7b-6b | `createProject` atómico |
| v9 | 2026-10-22 | Ronda PESTEL → Moddulo F2, Bloque 1; H38 a H50 | Aprobación con copia congelada y huella |
| v10 | 2026-10-22 | Cierre del Bloque 1; H51 a H53 | Procedencia declarada, documentación con cobertura real |
| v11 | 2026-11-02 | Bloque 2 (app PESTEL de Centinela ↔ F2), tandas T0, 1a, T2 y T6; H54 a H62 | Unicidad del vínculo, verificación segura |
| v12 | 2026-11-05 | Tandas T3, T4 y T5; reglas de Firestore de `pestel_analyses`; H63 a H69 | Ajustes humanos que viajan, huella de origen |
| v13 | 2026-11-07 | Tanda T7 hasta C3b (no es el C3b del historial); H70 a H73 | Gate de origen que confirma |
| v14 | 2026-11-09 | Tanda T7, C4 y C5; H73 corregida; H74 y siguientes | Medición de prompts con el modelo real |
| v15 | 2026-11-12 | Tanda T8 (T8a y T8b); H77 y H78 y siguientes | Retiro de una ruta con 410 |
| **v16** | 2026-11-13 | Cierre de H75 (informe cortado en silencio) y H80 (formato abierto) | **La tabla de síntesis de 59 patrones** (capa 1 del catálogo) |
| v17 | 2026-11-19 | Ronda del historial unificado (7b-7, C1a, C3a, C3b, C1b); H-N2, H-N3 y H-V1 a H-V39; escaneo de Fontana (NF) | Historial, copia congelada, reentrega |
| v18 | 2026-11-24 | C4a (lector y panel) y primera parte de la ronda de seguridad | Panel «Historial» |
| **v19** | 2026-12-03 | C4b («volver» en F3), C4c («volver» en F2) y 2c (panel de la Fase 2) | **Patrones 1 a 13** |
| **v20** | 2026-12-18 | Adjuntos del chat, H-V150, documentos como insumo (plan), territorio fuera de México | **Patrones 14 a 21** |
| **v21** | 2026-12-31 | Ingesta de documentos hasta docs-1b-C2; H-V150 a H-V227; 32 commits | **Patrones 22 a 34** |

---

## Anexo E. Claves de hallazgos, cortes y siglas

### E.1 Identificadores de hallazgos

| Clave | Qué significa | Ejemplo |
|---|---|---|
| **H01 … H82** | Hallazgo numerado de la bitácora hasta la v16 (auditoría de principios, guardado honesto, PESTEL ↔ F2). El texto, la gravedad y el estado están en su entrada | H15 = confirmación de impacto; H75 = informe cortado en silencio |
| **H-V1 … H-V227** | Hallazgo desde la v17 (la «V» viene de **v**ersionado, la ronda donde nació la serie). Siguen hasta la v21; **el siguiente libre es H-V228**. Los ids H-V2 a H-V7 se reusaron entre C1a y C3a-1 y se citan con su corte | H-V27 = reabrir fase; H-V150 = fallo del modelo en el chat |
| **H-N2, H-N3** | Corrección de NF2 y NF3, hecha en el corte 7b-7 | — |
| **NF1 … NF17** | Los 17 hallazgos del escaneo de Fontana ↔ F3 (Code los llamó N1 a N17). Se renombran para no confundirlos con los N del diagnóstico de PESTEL | NF2 = `undefined` en `entregar` |
| **N1 … N14** | Hallazgos del diagnóstico de PESTEL. En la v1 de este documento algunos N citados (por ejemplo «N10 de Fontana») corresponden a NF | N9 = auto-regenerado que sobrescribía ediciones |
| **H-P1, H-P2, H-P3, H-X, H-M2, H-M3, H-M3b…** | Identificadores de hallazgos de las rondas de confirmación de impacto y de PESTEL → F2 (v3 a v9). Cada uno se explica en su entrada de la bitácora | H-P1 = el M1 como nodo aprobable con gate de origen |
| **Estados** | *Corregido* (resuelto y verificado), *Pendiente (Grupo 2)* (espera su ronda de nivelación), *Abierto*, *Hipótesis de lectura* (visto en el código, sin ejecutar) | — |

### E.2 Grupos, bloques y rondas

| Clave | Qué significa |
|---|---|
| **Grupo 1** | Los tres defectos reales del inicio (persistencia de PESTEL, verificación de Fontana, Redactor roto). Cerrado el 2026-10-03 |
| **Grupo 2** | Rondas de nivelación del sistema contra los nueve principios, una por vacío grande (trazabilidad, aprobación con autoría, alertas de antigüedad, distinción de fuente, versionado, nivel geográfico) |
| **Grupo 3** | Revisión del lenguaje determinista en botones y prompts. Cerrado en lo textual el 2026-10-07 |
| **Bloque 1 y Bloque 2** | Ronda PESTEL → Moddulo F2: Bloque 1 = aprobación del M1 y candados dentro de Moddulo; Bloque 2 = la app PESTEL de Centinela ↔ F2 |
| **Bloques 3 y 4** | Requisitos de diseño pendientes: Reporte F3 y reapertura de fases cerradas con trabajo posterior |
| **Rondas 4, 5 y 6** | 4 = Fontana ↔ F3 con el contrato; 5 = shell y agente de Fontana; 6 = revisión contra los nueve principios |
| **Cortes 1 a 5 (documentos)** | Corte 1 = ingesta de documentos (hecho); 2 = consumo en el chat; 3 = Express y PESTEL; 4 = visión por bloques; 5 = F3 y Fontana |

### E.3 Cortes (los nombres de los commits)

| Clave | Qué es |
|---|---|
| **A, B0, B1** (v16) | Cortes que cerraron H75 (lectura de `stop_reason`, marca de fin, informe condensado) |
| **5a a 7b-n** (v6 a v8) | Serie de guardado honesto y escrituras atómicas |
| **7b-7** | Corrección de NF2 y NF3 y transacciones de `entregar` y `canal3/vincular` (`901c3a4`) |
| **M8** | Ronda de confirmación de impacto del reemplazo del análisis (candado con huella) |
| **C1a** | Núcleo del historial unificado (`lib/versionado/`) |
| **C1b-1 a C1b-3b** | Adopción del historial en las rutas de F2 y en el cierre de fase |
| **C3a-1, C3a-2, C3a-2b** | Adopción del historial en los resultados de F3 |
| **C3b** | La reentrega de Fontana confirma con huella en vez de sobrescribir (`db57881`). No es el «C3b» de las tandas de la v13 |
| **C4a** | Lector y panel «Historial» |
| **C4b** | «Volver» en F3 |
| **C4c** | «Volver» en F2 (C4c-0a: copia de motores; C4c-0b: adopción en importar, vincular y «Nuevo análisis») |
| **2c** | Panel «Historial» de la Fase 2 (2c-1 a 2c-2c) |
| **docs-1a-…** | Ingesta de documentos en el servidor (rutas, lectura segura de PDF, eliminar) |
| **docs-1b-…** | Pantalla de documentos (A, B2, B3a a B3c, C1 «usar / no usar», C2 eliminar) |
| **C4C-PRUEBA** | No es un corte: es la marca `[C4C-PRUEBA]` de los datos de prueba (`SEG-06`) |

### E.4 Otras claves y siglas

| Clave | Qué significa |
|---|---|
| **Hash de 7 caracteres** (`47332f0`) | Identificador de un commit; se consulta con `git show <hash>` |
| **`T` + dos dígitos** (T10) | Identificador de **técnica** del plan de 35 apps (T10 = Fontana). **`T` + un dígito** (T2, T5, T8) en la v11 a v15: **tandas** de trabajo del Bloque 2. No son lo mismo |
| **`M` + número** | Según el contexto: módulo o motor (M1 = análisis de origen de F2; M3 = síntesis; M4 = veredicto de F3) o caso numerado de la auditoría de confirmación de impacto (M3, M4, M7, M8). Cada entrada lo aclara |
| **F1 a F9** | Las nueve fases de Moddulo (2.1) |
| **DIE / Reporte F3** | Documento de cierre de F3: foto fija de síntesis, tablero y veredicto |
| **XPCTO, RDA, PIP** | Siglas del producto que definen los documentos rectores y `CLAUDE.md`; esta v2 no las redefine |
| **Huella** | Resumen matemático (hash) de un contenido; si el contenido cambia, la huella cambia. Sirve para saber si algo se movió |
| **Candado H15** | Confirmación de impacto: antes de un cambio que descarta algo, el servidor dice qué se perdería y pide confirmar con la huella de lo que la persona vio |
| **Gate de origen** | Revisión que confirma, sin bloquear, si lo que se importa tiene algo que decir (no aprobado, no vigente, sesgos sin revisar) |
| **Copia congelada** | Copia de lo aprobado que es lo único que consumen los procesos posteriores |
| **Lápida** | Marca que oculta un documento antes de borrar sus archivos, para poder reintentar el borrado |
| **409, 403, 410, 422** | Códigos de respuesta del servidor: 409 conflicto o «pide confirmación»; 403 sin permiso; 410 ruta retirada; 422 dato que no cumple una regla |
| **SSE / stream** | Respuesta que llega por partes (el chat del asistente) |
| **Mock** | Simulador de Firestore que usan las pruebas (9.3) |

---

## Anexo F. Claves del propio documento

| Clave | Significado |
|---|---|
| **Categorías de patrón** | `SEG` Seguridad · `INT` Integridad de datos e IA · `ARQ` Arquitectura de datos · `CIC` Ciclo de vida de recursos · `VER` Versionado, historial y «volver» (**nueva en la v2**) · `PRO` Proceso de desarrollo · `DIS` Diseño visual · `DOC` Documentación viva |
| **Clave de patrón** (`INT-27`) | Categoría y número de orden dentro de ella. Es **permanente**: no se renumera aunque se agreguen patrones (los nuevos van al final de su categoría) |
| **Origen** (columna) | De qué capa viene el patrón: `v16` (tabla de síntesis, 59 patrones) o `v19 n.º 7` (el patrón número 7 de la lista de la bitácora v19), `v20 n.º …`, `v21 n.º …` |
| **Entradas** (columna) | Hallazgos de la bitácora que lo sustentan (la «y» entre paréntesis indica hallazgos relacionados) |
| **Madurez** | *sólido* = sale de código construido, probado y verificado · *propuesto* = diseño razonado, sin construir · *por validar* = hipótesis por contrastar |
| **R1, R2, R3** | Respuestas ante un cambio aguas arriba (4.2): R1 automática con aviso · R2 propuesta y decisión de la persona · R3 lo que nunca se hace (sobrescribir en silencio, bloquear o decidir por la persona) |
| **C1 a C6** | Grupos de cláusulas del contrato app ↔ fase (6): identidad y vínculo, integridad y versión, decisión humana, propagación, operación, exportaciones y autorización de IA. Las cláusulas se numeran del 1 al 22 |
| **Estado de etapa** | *Hecha* · *Parcial* · *No empezada* (4.8) |
| **¿Viola?** | Si hoy el sistema hace algo que la regla prohíbe (bloquear, sobrescribir en silencio) o no cumple lo que exige (4.6) |
| **Sin re-verificar / sin dato** | Lo primero: el dato viene de una ronda anterior y no se comprobó de nuevo. Lo segundo: Code no pudo comprobarlo y no se estimó |
| **Arquetipo** | Familia de apps con necesidades parecidas (Anexo A) |
| **Nombres vigentes** | Sefix-AI (no «Data-I»); Centinela (no «Monitor») (2.1) |

---

## Anexo G. Equivalencias de numeración de la bitácora

*Las bitácoras v19, v20 y v21 numeran sus patrones del 1 al 34. Esta tabla dice qué clave tiene cada uno en este documento. Los 59 patrones de la v16 no tenían número en la bitácora: se identifican por su nombre y su clave de la sección 3.*

| N.º en la bitácora | Versión | Clave | Patrón |
|---|---|---|---|
| 1 | v19 | `VER-01` | «Volver» como acto versionado con pregunta y confirmación |
| 2 | v19 | `VER-02` | El «volver» no toca otras apps y lo dice |
| 3 | v19 | `VER-03` | La versión previa (la «Versión 1») nace dentro del primer evento |
| 4 | v19 | `VER-04` | Datos aditivos y opcionales en el evento o el contenido |
| 5 | v19 | `VER-05` | Una fecha original sobrevive a las cadenas de «volver» |
| 6 | v19 | `VER-06` | La proyección viva y el contenido de la versión se separan |
| 7 | v19 | `VER-07` | El lector agrega campos aditivos con 0 lecturas extra |
| 8 | v19 | `PRO-11` | Caracterización primero; un snapshot «que no se edita» solo se actualiza con permiso explícito |
| 9 | v19 | `PRO-12` | Cableado paralelo y regla de tres (H-V100) |
| 10 | v19 | `VER-08` | Guard por `revision.n` capturado antes del modelo |
| 11 | v19 | `PRO-13` | El mock fiel |
| 12 | v19 | `DIS-05` | Identidad visible (decisión de Raúl, H-V120) |
| 13 | v19 | `SEG-06` | Siembras de verificación marcadas y con confirmación tecleada |
| 14 | v20 | `INT-27` | Autorización explícita de cada llamada al modelo |
| 15 | v20 | `INT-28` | Rechazar, nunca recortar |
| 16 | v20 | `INT-29` | El cuerpo de `start()` de un stream de modelo lleva su propio `try/catch` |
| 17 | v20 | `INT-30` | Marcas de adjunto armadas por el servidor |
| 18 | v20 | `ARQ-08` | Documento como insumo del proyecto |
| 19 | v20 | `PRO-14` | Mock fiel y escáner estático de consola |
| 20 | v20 | `PRO-15` | La fecha del commit se comprueba contra `date +%y-%m-%d` |
| 21 | v20 | `SEG-07` | Siembras de verificación con confirmación tecleada |
| 22 | v21 | `SEG-08` | Reglas de Storage |
| 23 | v21 | `SEG-09` | Leer archivos no confiables en un proceso hijo vigilado desde fuera |
| 24 | v21 | `PRO-16` | Rastreo de archivos de Next |
| 25 | v21 | `SEG-10` | Línea de registro con vocabulario cerrado |
| 26 | v21 | `CIC-07` | Eliminar en pasos reintentables con lápida y constancia |
| 27 | v21 | `DIS-06` | Operación de pantalla con bloqueo síncrono por nombre |
| 28 | v21 | `PRO-17` | Interruptor de pantalla apagada hasta el corte que cierra la promesa de los textos |
| 29 | v21 | `DIS-07` | Confirmación que debe caducar sola |
| 30 | v21 | `DIS-08` | El texto de confirmación se comprueba contra lo que de verdad se guarda |
| 31 | v21 | `PRO-18` | Medir en un entorno desechable y retirarlo |
| 32 | v21 | `PRO-19` | Cifras provisionales de límites duros |
| 33 | v21 | `DIS-09` | Diálogo de confirmación propio y accesible para lo que no se deshace |
| 34 | v21 | `PRO-20` | La duración de una operación se acota con un tope de producto y se mide |
