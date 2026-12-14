// Interface texts. Inventory values (estados, tipos, places) are data and stay as they are in the workbook.
export const LANGS = [['ru', 'Русский'], ['es', 'Español']]

const RU = {
  'app.title': 'Инвентарь', 'loading': 'Загрузка…', 'cancel': 'Отмена', 'close': 'Закрыть', 'save': 'Сохранить', 'row': 'Строка',
  'top.user': 'Ваше имя',
  'nav.resumen': 'Сводка', 'nav.inventario': 'Инвентарь', 'nav.guias': 'Накладные', 'nav.movimientos': 'Журнал движений', 'nav.ajustes': 'Настройки',

  'f.pieza_id': 'ID позиции', 'f.serial': 'Серийный №', 'f.componente': 'Наименование', 'f.posicion_sello': 'Позиция протектора (UT/LT)',
  'f.estado': 'Состояние', 'f.ubicacion': 'Место / скважина', 'f.categoria': 'Категория', 'f.tipo': 'Тип', 'f.unidad': 'Ед. изм.', 'f.cantidad': 'Количество',
  'f.costo_unitario': 'Цена за ед., USD', 'f.valor_bruto': 'Стоимость, USD', 'f.valor_registrado': 'Учётная стоимость, USD',
  'f.fecha_ult_mov': 'Последнее движение', 'f.guia_ult': 'Накладная', 'f.observaciones': 'Примечания', 'f.fecha': 'Дата', 'f.nota': 'Комментарий',
  'f.usuario': 'Кто', 'f.motivo': 'Причина', 'f.guia_ref': '№ накладной (если есть)', 'f.clase': 'Вид места', 'f.valor': 'Значение', 'f.lineas': 'Список позиций',
  'f.numero': 'Номер', 'f.origen': 'Откуда', 'f.destino': 'Куда', 'f.estado_destino': 'Состояние по прибытии', 'f.fecha_emision': 'Дата оформления',
  'f.fecha_inicio': 'Начало перевозки', 'f.fecha_fin': 'Окончание перевозки', 'f.punto_partida': 'Адрес отправления', 'f.punto_llegada': 'Адрес прибытия',
  'f.dest_nombre': 'Получатель', 'f.dest_ruc': 'RUC / CI получателя', 'f.transp_nombre': 'Перевозчик / водитель', 'f.transp_ruc': 'RUC / CI перевозчика', 'f.transp_placa': 'Номер машины',
  'f.empresa_nombre': 'Название компании', 'f.empresa_ruc': 'RUC компании', 'f.empresa_direccion': 'Адрес компании',
  'f.guia_estab': 'Код подразделения (3 цифры)', 'f.guia_pto': 'Код пункта выдачи (3 цифры)', 'f.guia_next': 'Следующий номер', 'f.guia_digitos': 'Цифр в номере',

  'col.registros': 'Позиций', 'col.unidades': 'Штук', 'col.ft': 'Футов (FT)', 'col.bruto': 'Стоимость, USD', 'col.registrado': 'Учётная, USD', 'col.sin_costo': 'Без цены', 'col.total': 'Итого',
  'k.registros': 'Позиций в учёте', 'k.bruto': 'Стоимость (кол-во × цена), USD', 'k.registrado': 'Учётная стоимость, USD', 'k.diferencia': 'Разница, USD',
  'k.transito': 'В пути', 'k.sin_costo': 'Без цены', 'k.costo_cero': 'С нулевой ценой', 'k.sellos': 'Протекторы без UT/LT', 'k.por_confirmar': 'Место не подтверждено',
  'k.contradiccion': '«Instalado», но не на скважине', 'k.pozos': 'Скважин с установленным оборудованием', 'k.open': 'Показать эти позиции',
  'dash.empty': 'Инвентарь пуст', 'dash.empty.hint': 'Загрузите файл Excel с инвентарём или добавьте позиции вручную.', 'dash.empty.import': 'Загрузить из Excel', 'dash.empty.manual': 'Добавить вручную',

  'flag.transito': 'В пути', 'flag.sin_costo': 'Нет цены', 'flag.costo_cero': 'Цена равна нулю', 'flag.sello': 'Не указана позиция UT/LT',
  'flag.por_confirmar': 'Место не подтверждено', 'flag.contradiccion': 'Состояние «Instalado», но место — не скважина',
  'inv.search': 'Поиск: ID, серийный №, наименование, примечание', 'inv.all.estado': 'Все состояния', 'inv.all.ubicacion': 'Все места', 'inv.all.categoria': 'Все категории',
  'inv.all.tipo': 'Все типы', 'inv.all.flag': 'Все позиции', 'inv.reset': 'Сбросить', 'inv.new': 'Новая позиция', 'inv.none': 'Ничего не найдено',
  'inv.shown': 'Показано {n} из {m} · {u} шт. · {ft} FT · {b} USD', 'inv.page': 'Стр. {p} из {n}', 'inv.selall': 'Выбрать все найденные ({n})',
  'sel.count': 'Выбрано: {n}', 'sel.move': 'Переместить / сменить состояние', 'sel.guide': 'Создать накладную', 'sel.clear': 'Снять выбор',
  'sel.err.title': 'По этому списку нельзя создать накладную:', 'sel.err.max': 'В одной накладной не более {n} строк.', 'sel.err.mixed': 'Позиции находятся в разных местах:',
  'sel.err.pending': 'Место «{p}» не подтверждено. Сначала укажите фактическое место через «Переместить».', 'sel.err.transit': 'Уже в пути по другой накладной:', 'sel.err.zero': 'Нулевое количество:',
  'det.history': 'История позиции', 'det.edit': 'Изменить', 'det.delete': 'Удалить', 'det.open.guide': 'Открыть накладную',
  'det.locked': 'В пути по накладной {n} → {d}. Изменения закрыты до приёмки или аннулирования.',
  'form.serial.ph': 'если пусто — как ID', 'form.cost.ph': 'пусто = цена неизвестна', 'form.reason': 'Причина изменения',
  'form.edit.hint': 'Состояние ({e}) и место ({u}) меняются только через «Переместить» или накладную.',
  'form.nolists': 'Списки категорий и типов пусты. Заполните их или загрузите Excel:', 'form.created': 'Позиция добавлена', 'form.saved': 'Изменения сохранены', 'form.nochange': 'Изменений нет',
  'del.warn': 'Позиция будет удалена из инвентаря. Запись об удалении останется в журнале.', 'del.done': 'Позиция удалена',
  'move.keep': '— не менять —', 'move.apply': 'Применить', 'move.done': 'Изменено позиций: {n}.', 'move.skipped': 'Уже были в этом состоянии: {n}.',
  'move.hint': 'Ручное изменение без накладной. Если хотя бы одну позицию изменить нельзя, не изменится ни одна.',

  'log.search': 'Поиск: ID, наименование, накладная, комментарий', 'log.tipo': 'Операция', 'log.all.tipo': 'Все операции', 'log.desde': 'с', 'log.hasta': 'по',
  'log.none': 'Записей нет', 'log.total': 'Записей: {n}', 'log.registered': 'Внесено',
  'mt.IMPORT': 'Начальный остаток', 'mt.ALTA': 'Ручной ввод', 'mt.EDICION': 'Правка карточки', 'mt.MOVIMIENTO': 'Перемещение', 'mt.DIVISION': 'Разделение',
  'mt.GUIA_EMITIDA': 'Отправлено', 'mt.GUIA_RECIBIDA': 'Принято', 'mt.GUIA_ANULADA': 'Накладная аннулирована', 'mt.BAJA': 'Удаление',

  'gs.BORRADOR': 'Черновик', 'gs.EMITIDA': 'В пути', 'gs.RECIBIDA': 'Принята', 'gs.ANULADA': 'Аннулирована',
  'g.new': 'Новая накладная', 'g.draft': 'Черновик накладной', 'g.title': 'Накладная', 'g.none': 'Накладных пока нет', 'g.nonumber': 'без номера',
  'g.status': 'Статус', 'g.route': 'Маршрут', 'g.motivo': 'Причина перевозки', 'g.lines': 'Позиции', 'g.received': 'Принята', 'g.updated': 'Изменена',
  'g.list.hint': 'Чтобы создать накладную по списку: отметьте позиции в разделе «Инвентарь» и нажмите «Создать накладную».',
  'g.editor.hint': 'Черновик ничего не меняет в инвентаре. Позиции уходят «в путь» только после оформления.',
  'g.dest.manual': '＋ Ввести вручную…', 'f.destino_nuevo': 'Название места / скважины', 'f.destino_clase': 'Вид места',
  'g.dest.new': 'Этого места нет в списке. Оно будет добавлено в справочник при сохранении накладной.', 'g.dest.exists': 'Такое место уже есть в списке: «{p}». Будет использовано оно.',
  'g.estado.later': '— указать при приёмке —', 'g.available': 'В наличии', 'g.qty.send': 'Отправить', 'g.remove': 'Убрать из списка',
  'g.partial': 'Частичная отправка: {r} {u} останется на месте, отправляемая часть получит свой ID.', 'g.total': 'Строк: {n}', 'g.nolines': 'Список пуст. Добавьте позиции поиском ниже.',
  'g.add': 'Добавить позицию:', 'g.add.ph': 'ID, серийный № или наименование', 'g.add.noorigin': 'Сначала выберите место отправления.', 'g.add.none': 'В «{p}» свободных позиций по запросу нет.',
  'g.origin.title': 'Сменить место отправления?', 'g.origin.text': 'В списке {n} поз. из прежнего места. Список будет очищен.', 'g.origin.ok': 'Сменить и очистить',
  'g.save': 'Сохранить черновик', 'g.saved': 'Черновик сохранён', 'g.delete': 'Удалить черновик', 'g.delete.text': 'Черновик будет удалён. Инвентарь не изменится.', 'g.deleted': 'Черновик удалён',
  'g.issue': 'Оформить', 'g.issue.ok': 'Оформить и отправить', 'g.issue.auto': 'Номер будет присвоен автоматически:', 'g.issue.manual': 'Или укажите свой номер (например 001-001-0000123)',
  'g.issue.warn': 'После оформления {n} поз. перейдут в состояние «En tránsito» ({o} → {d}). Накладную уже нельзя будет изменить — только принять или аннулировать.',
  'g.issued': 'Накладная {n} оформлена', 'g.print': 'Печать / PDF', 'g.receive': 'Принять', 'g.receive.date': 'Дата приёмки', 'g.receive.text': 'Позиции будут записаны в «{d}» с выбранным состоянием.',
  'g.received.done': 'Накладная принята', 'g.annul': 'Аннулировать', 'g.annul.text': 'Позиции вернутся в «{o}» в прежнее состояние. Номер накладной повторно не используется.', 'g.annulled.done': 'Накладная аннулирована',
  'g.transit.hint': 'В пути {n} поз.: {o} → {d}. Когда груз прибудет, нажмите «Принять».', 'g.received.hint': 'Принята {f}. Позиции находятся в «{d}», состояние: {e}.',
  'g.annulled.hint': 'Аннулирована. Причина:', 'g.nocompany': 'В шапке документа нет названия компании. Укажите его:',

  'set.company': 'Компания и нумерация накладных', 'set.company.hint': 'Эти данные печатаются в шапке накладной. Номер имеет вид 001-001-0000001.', 'set.saved': 'Настройки сохранены',
  'set.lists': 'Справочники', 'set.lists.hint': 'Удалить можно только значение, которое нигде не используется.', 'set.list.new': 'Новое значение', 'set.list.del': 'Удалить',
  'clase.BASE': 'Склад / база', 'clase.POZO': 'Скважина', 'clase.PENDIENTE': 'Не подтверждено',
  'imp.title': 'Загрузка из Excel', 'imp.hint': 'Файл с листом «INVENTARIO FINAL» (те же столбцы, что в вашей книге). Перед загрузкой будет показана проверка.', 'imp.choose': 'Выбрать файл Excel',
  'imp.file': 'Файл: {f}, лист: {h}', 'imp.compare': 'Сверьте эти цифры с листом RESUMEN вашего файла.', 'imp.extra': 'Дополнительных столбцов сохранено: {n} (вернутся при экспорте).',
  'imp.places': 'Новые места ({n})', 'imp.places.hint': 'Проверьте вид каждого места: от него зависит, какие состояния там допустимы.',
  'imp.mode': 'Что делать с текущими данными', 'imp.mode.add': 'Добавить только новые позиции (уже есть в учёте: {n} — будут пропущены)', 'imp.mode.replace': 'Заменить всё содержимым файла',
  'imp.replace.confirm': 'Да, удалить текущие данные ({n} поз., весь журнал и все накладные) и загрузить файл', 'imp.run': 'Загрузить {n} поз.', 'imp.done': 'Загружено позиций: {n}.', 'imp.skipped': 'Пропущено (уже есть): {n}.',
  'exp.title': 'Выгрузка в Excel', 'exp.hint': 'Инвентарь в том же формате столбцов, плюс журнал движений и накладные.', 'exp.button': 'Скачать Excel', 'exp.done': 'Выгружено позиций: {n}',

  'e.validacion': 'Проверьте данные:', 'e.piezas_con_problemas': 'Операция не выполнена. Проблемные позиции:', 'e.validacion_archivo': 'В файле есть ошибки, ничего не загружено:',
  'e.requerido': 'обязательное поле', 'e.muy_largo': 'слишком длинное значение', 'e.valor_no_permitido': 'недопустимое значение', 'e.no_numero': 'должно быть число',
  'e.negativo': 'не может быть отрицательным', 'e.muy_grande': 'слишком большое число', 'e.unidad_entera': 'для штук количество должно быть целым',
  'e.fecha_invalida': 'неверная дата', 'e.fecha_futura': 'дата в будущем', 'e.fecha_anterior_emision': 'раньше даты оформления накладной', 'e.fin_antes_de_inicio': 'окончание раньше начала',
  'e.no_en_catalogo': 'нет в справочнике', 'e.estado_requiere_pozo': 'это состояние возможно только на скважине', 'e.disponible_requiere_base': '«Disponible» возможно только на складе / базе',
  'e.transito_solo_por_guia': '«En tránsito» ставится только накладной', 'e.duplicado_en_archivo': 'ID повторяется в файле', 'e.pieza_duplicada': 'позиция с таким ID уже есть',
  'e.conflicto': 'Данные изменились, пока вы работали. Обновите страницу и повторите.', 'e.pieza_en_transito': 'позиция в пути по накладной', 'e.pieza_en_borrador': 'Позиция включена в черновик накладной. Сначала уберите её оттуда.',
  'e.modificada': 'позиция изменена кем-то ещё — обновите страницу', 'e.no_existe': 'позиция не найдена', 'e.no_esta_en_origen': 'позиция находится не в месте отправления',
  'e.cantidad_invalida': 'укажите количество больше нуля', 'e.cantidad_excede': 'больше, чем есть в наличии', 'e.demasiadas_lineas': 'слишком много строк', 'e.demasiadas_piezas': 'Слишком много позиций за один раз.',
  'e.igual_origen': 'совпадает с местом отправления', 'e.ubicacion_pendiente': 'неподтверждённое место использовать нельзя', 'e.estado_no_valido_destino': 'это состояние недопустимо в месте назначения',
  'e.formato_numero': 'формат: 001-001-0000123', 'e.numero_duplicado': 'Такой номер накладной уже использован', 'e.estado_guia': 'Накладная уже в другом статусе. Обновите страницу.',
  'e.hay_guias_emitidas': 'Есть накладные «в пути». Сначала примите или аннулируйте их.', 'e.falta_confirmacion': 'Подтвердите замену данных.', 'e.sin_piezas': 'Не выбрано ни одной позиции.',
  'e.sin_cambios': 'Нечего менять: укажите новое состояние или место.', 'e.catalogo_duplicado': 'Такое значение уже есть.', 'e.catalogo_en_uso': 'Значение используется, удалить нельзя.',
  'e.catalogo_fijo': 'Это значение удалить нельзя.', 'e.tres_digitos': 'ровно 3 цифры', 'e.entero_positivo': 'целое число больше нуля', 'e.json_invalido': 'Неверный запрос.',
  'e.no_encontrado': 'Не найдено.', 'e.error_interno': 'Ошибка сервера. Действие не выполнено.', 'e.red': 'Нет связи с сервером. Действие не выполнено.',
  'e.archivo_ilegible': 'Не удалось прочитать файл. Нужен файл Excel (.xlsx).', 'e.archivo_grande': 'Файл больше 20 МБ.', 'e.faltan_columnas': 'В файле не найдены обязательные столбцы:', 'e.sin_filas': 'В файле нет строк с данными.',
}

const ES = {
  'app.title': 'Inventario', 'loading': 'Cargando…', 'cancel': 'Cancelar', 'close': 'Cerrar', 'save': 'Guardar', 'row': 'Fila',
  'top.user': 'Su nombre',
  'nav.resumen': 'Resumen', 'nav.inventario': 'Inventario', 'nav.guias': 'Guías de remisión', 'nav.movimientos': 'Movimientos', 'nav.ajustes': 'Ajustes',

  'f.pieza_id': 'ID pieza', 'f.serial': 'Serial', 'f.componente': 'Componente', 'f.posicion_sello': 'Posición sello (UT/LT)',
  'f.estado': 'Estado', 'f.ubicacion': 'Ubicación / pozo', 'f.categoria': 'Categoría', 'f.tipo': 'Tipo', 'f.unidad': 'Unidad', 'f.cantidad': 'Cantidad',
  'f.costo_unitario': 'Costo unitario USD', 'f.valor_bruto': 'Valor bruto USD', 'f.valor_registrado': 'Valor registrado USD',
  'f.fecha_ult_mov': 'Últ. movimiento', 'f.guia_ult': 'Guía', 'f.observaciones': 'Observaciones', 'f.fecha': 'Fecha', 'f.nota': 'Nota',
  'f.usuario': 'Usuario', 'f.motivo': 'Motivo', 'f.guia_ref': 'Nº de guía (si existe)', 'f.clase': 'Clase de lugar', 'f.valor': 'Valor', 'f.lineas': 'Lista de piezas',
  'f.numero': 'Número', 'f.origen': 'Origen', 'f.destino': 'Destino', 'f.estado_destino': 'Estado al llegar', 'f.fecha_emision': 'Fecha de emisión',
  'f.fecha_inicio': 'Inicio del traslado', 'f.fecha_fin': 'Fin del traslado', 'f.punto_partida': 'Punto de partida', 'f.punto_llegada': 'Punto de llegada',
  'f.dest_nombre': 'Destinatario', 'f.dest_ruc': 'RUC / CI destinatario', 'f.transp_nombre': 'Transportista / conductor', 'f.transp_ruc': 'RUC / CI transportista', 'f.transp_placa': 'Placa',
  'f.empresa_nombre': 'Nombre de la empresa', 'f.empresa_ruc': 'RUC de la empresa', 'f.empresa_direccion': 'Dirección de la empresa',
  'f.guia_estab': 'Establecimiento (3 dígitos)', 'f.guia_pto': 'Punto de emisión (3 dígitos)', 'f.guia_next': 'Siguiente número', 'f.guia_digitos': 'Dígitos del número',

  'col.registros': 'Registros', 'col.unidades': 'Unidades', 'col.ft': 'FT', 'col.bruto': 'Bruto USD', 'col.registrado': 'Registrado USD', 'col.sin_costo': 'Sin costo', 'col.total': 'Total',
  'k.registros': 'Registros (piezas)', 'k.bruto': 'Valor bruto USD', 'k.registrado': 'Valor registrado USD', 'k.diferencia': 'Diferencia USD',
  'k.transito': 'En tránsito', 'k.sin_costo': 'Piezas sin costo', 'k.costo_cero': 'Piezas con costo cero', 'k.sellos': 'Sellos sin posición UT/LT', 'k.por_confirmar': 'Ubicación por confirmar',
  'k.contradiccion': 'Instalado fuera de pozo', 'k.pozos': 'Pozos con equipo instalado', 'k.open': 'Ver estas piezas',
  'dash.empty': 'El inventario está vacío', 'dash.empty.hint': 'Cargue el archivo Excel del inventario o agregue piezas manualmente.', 'dash.empty.import': 'Cargar desde Excel', 'dash.empty.manual': 'Agregar manualmente',

  'flag.transito': 'En tránsito', 'flag.sin_costo': 'Sin costo', 'flag.costo_cero': 'Costo cero', 'flag.sello': 'Falta posición UT/LT',
  'flag.por_confirmar': 'Ubicación por confirmar', 'flag.contradiccion': 'Estado Instalado pero el lugar no es un pozo',
  'inv.search': 'Buscar: ID, serial, componente, observación', 'inv.all.estado': 'Todos los estados', 'inv.all.ubicacion': 'Todas las ubicaciones', 'inv.all.categoria': 'Todas las categorías',
  'inv.all.tipo': 'Todos los tipos', 'inv.all.flag': 'Todas las piezas', 'inv.reset': 'Limpiar', 'inv.new': 'Nueva pieza', 'inv.none': 'Sin resultados',
  'inv.shown': '{n} de {m} · {u} unidades · {ft} FT · {b} USD', 'inv.page': 'Pág. {p} de {n}', 'inv.selall': 'Seleccionar todo lo filtrado ({n})',
  'sel.count': 'Seleccionadas: {n}', 'sel.move': 'Mover / cambiar estado', 'sel.guide': 'Crear guía de remisión', 'sel.clear': 'Quitar selección',
  'sel.err.title': 'No se puede crear una guía con esta lista:', 'sel.err.max': 'Una guía admite como máximo {n} líneas.', 'sel.err.mixed': 'Las piezas están en lugares distintos:',
  'sel.err.pending': 'La ubicación «{p}» no está confirmada. Primero indique el lugar real con «Mover».', 'sel.err.transit': 'Ya están en tránsito con otra guía:', 'sel.err.zero': 'Cantidad cero:',
  'det.history': 'Historial de la pieza', 'det.edit': 'Editar', 'det.delete': 'Eliminar', 'det.open.guide': 'Abrir guía',
  'det.locked': 'En tránsito con la guía {n} → {d}. Bloqueada hasta la recepción o anulación.',
  'form.serial.ph': 'vacío = igual al ID', 'form.cost.ph': 'vacío = costo desconocido', 'form.reason': 'Motivo del cambio',
  'form.edit.hint': 'El estado ({e}) y la ubicación ({u}) solo cambian con «Mover» o con una guía.',
  'form.nolists': 'Las listas de categorías y tipos están vacías. Complételas o cargue el Excel:', 'form.created': 'Pieza agregada', 'form.saved': 'Cambios guardados', 'form.nochange': 'Sin cambios',
  'del.warn': 'La pieza se eliminará del inventario. El registro de la baja queda en el historial.', 'del.done': 'Pieza eliminada',
  'move.keep': '— no cambiar —', 'move.apply': 'Aplicar', 'move.done': 'Piezas modificadas: {n}.', 'move.skipped': 'Ya estaban así: {n}.',
  'move.hint': 'Cambio manual sin guía. Si alguna pieza no se puede cambiar, no se cambia ninguna.',

  'log.search': 'Buscar: ID, componente, guía, nota', 'log.tipo': 'Operación', 'log.all.tipo': 'Todas las operaciones', 'log.desde': 'desde', 'log.hasta': 'hasta',
  'log.none': 'Sin registros', 'log.total': 'Registros: {n}', 'log.registered': 'Registrado',
  'mt.IMPORT': 'Saldo inicial', 'mt.ALTA': 'Ingreso manual', 'mt.EDICION': 'Edición', 'mt.MOVIMIENTO': 'Movimiento', 'mt.DIVISION': 'División',
  'mt.GUIA_EMITIDA': 'Despachada', 'mt.GUIA_RECIBIDA': 'Recibida', 'mt.GUIA_ANULADA': 'Guía anulada', 'mt.BAJA': 'Baja',

  'gs.BORRADOR': 'Borrador', 'gs.EMITIDA': 'En tránsito', 'gs.RECIBIDA': 'Recibida', 'gs.ANULADA': 'Anulada',
  'g.new': 'Nueva guía', 'g.draft': 'Borrador de guía', 'g.title': 'Guía', 'g.none': 'Aún no hay guías', 'g.nonumber': 'sin número',
  'g.status': 'Estado', 'g.route': 'Ruta', 'g.motivo': 'Motivo del traslado', 'g.lines': 'Piezas', 'g.received': 'Recibida', 'g.updated': 'Modificada',
  'g.list.hint': 'Para crear una guía desde una lista: marque las piezas en «Inventario» y pulse «Crear guía de remisión».',
  'g.editor.hint': 'El borrador no cambia el inventario. Las piezas pasan a tránsito solo al emitir.',
  'g.dest.manual': '＋ Escribir a mano…', 'f.destino_nuevo': 'Nombre del lugar / pozo', 'f.destino_clase': 'Clase de lugar',
  'g.dest.new': 'Este lugar no está en la lista. Se agregará a las listas al guardar la guía.', 'g.dest.exists': 'Ese lugar ya está en la lista: «{p}». Se usará ese.',
  'g.estado.later': '— indicar al recibir —', 'g.available': 'Disponible', 'g.qty.send': 'Enviar', 'g.remove': 'Quitar de la lista',
  'g.partial': 'Envío parcial: quedan {r} {u} en el lugar; la parte enviada recibe su propio ID.', 'g.total': 'Líneas: {n}', 'g.nolines': 'La lista está vacía. Agregue piezas con el buscador de abajo.',
  'g.add': 'Agregar pieza:', 'g.add.ph': 'ID, serial o componente', 'g.add.noorigin': 'Primero elija el origen.', 'g.add.none': 'No hay piezas libres en «{p}» para esa búsqueda.',
  'g.origin.title': '¿Cambiar el origen?', 'g.origin.text': 'La lista tiene {n} piezas del origen anterior. Se vaciará.', 'g.origin.ok': 'Cambiar y vaciar',
  'g.save': 'Guardar borrador', 'g.saved': 'Borrador guardado', 'g.delete': 'Eliminar borrador', 'g.delete.text': 'Se eliminará el borrador. El inventario no cambia.', 'g.deleted': 'Borrador eliminado',
  'g.issue': 'Emitir', 'g.issue.ok': 'Emitir y despachar', 'g.issue.auto': 'El número se asigna automáticamente:', 'g.issue.manual': 'O indique su propio número (p. ej. 001-001-0000123)',
  'g.issue.warn': 'Al emitir, {n} piezas pasan a «En tránsito» ({o} → {d}). La guía ya no se podrá editar: solo recibir o anular.',
  'g.issued': 'Guía {n} emitida', 'g.print': 'Imprimir / PDF', 'g.receive': 'Recibir', 'g.receive.date': 'Fecha de recepción', 'g.receive.text': 'Las piezas quedarán en «{d}» con el estado elegido.',
  'g.received.done': 'Guía recibida', 'g.annul': 'Anular', 'g.annul.text': 'Las piezas vuelven a «{o}» con su estado anterior. El número de la guía no se reutiliza.', 'g.annulled.done': 'Guía anulada',
  'g.transit.hint': '{n} piezas en tránsito: {o} → {d}. Cuando llegue la carga, pulse «Recibir».', 'g.received.hint': 'Recibida el {f}. Las piezas están en «{d}», estado: {e}.',
  'g.annulled.hint': 'Anulada. Motivo:', 'g.nocompany': 'El encabezado del documento no tiene el nombre de la empresa. Indíquelo en:',

  'set.company': 'Empresa y numeración de guías', 'set.company.hint': 'Estos datos se imprimen en el encabezado de la guía. El número tiene la forma 001-001-0000001.', 'set.saved': 'Ajustes guardados',
  'set.lists': 'Listas', 'set.lists.hint': 'Solo se puede eliminar un valor que no esté en uso.', 'set.list.new': 'Nuevo valor', 'set.list.del': 'Eliminar',
  'clase.BASE': 'Bodega / base', 'clase.POZO': 'Pozo', 'clase.PENDIENTE': 'Por confirmar',
  'imp.title': 'Cargar desde Excel', 'imp.hint': 'Archivo con la hoja «INVENTARIO FINAL» (las mismas columnas de su libro). Antes de cargar se muestra una verificación.', 'imp.choose': 'Elegir archivo Excel',
  'imp.file': 'Archivo: {f}, hoja: {h}', 'imp.compare': 'Compare estas cifras con la hoja RESUMEN de su archivo.', 'imp.extra': 'Columnas adicionales conservadas: {n} (vuelven al exportar).',
  'imp.places': 'Lugares nuevos ({n})', 'imp.places.hint': 'Revise la clase de cada lugar: de ella depende qué estados se permiten allí.',
  'imp.mode': 'Qué hacer con los datos actuales', 'imp.mode.add': 'Agregar solo las piezas nuevas (ya existen: {n}; se omiten)', 'imp.mode.replace': 'Reemplazar todo por el contenido del archivo',
  'imp.replace.confirm': 'Sí, eliminar los datos actuales ({n} piezas, todo el historial y todas las guías) y cargar el archivo', 'imp.run': 'Cargar {n} piezas', 'imp.done': 'Piezas cargadas: {n}.', 'imp.skipped': 'Omitidas (ya existen): {n}.',
  'exp.title': 'Exportar a Excel', 'exp.hint': 'El inventario con las mismas columnas, más los movimientos y las guías.', 'exp.button': 'Descargar Excel', 'exp.done': 'Piezas exportadas: {n}',

  'e.validacion': 'Revise los datos:', 'e.piezas_con_problemas': 'No se realizó la operación. Piezas con problemas:', 'e.validacion_archivo': 'El archivo tiene errores; no se cargó nada:',
  'e.requerido': 'campo obligatorio', 'e.muy_largo': 'valor demasiado largo', 'e.valor_no_permitido': 'valor no permitido', 'e.no_numero': 'debe ser un número',
  'e.negativo': 'no puede ser negativo', 'e.muy_grande': 'número demasiado grande', 'e.unidad_entera': 'para «Unidad» la cantidad debe ser entera',
  'e.fecha_invalida': 'fecha no válida', 'e.fecha_futura': 'fecha futura', 'e.fecha_anterior_emision': 'anterior a la emisión de la guía', 'e.fin_antes_de_inicio': 'el fin es anterior al inicio',
  'e.no_en_catalogo': 'no está en la lista', 'e.estado_requiere_pozo': 'este estado solo es posible en un pozo', 'e.disponible_requiere_base': '«Disponible» solo es posible en bodega / base',
  'e.transito_solo_por_guia': '«En tránsito» solo se asigna con una guía', 'e.duplicado_en_archivo': 'ID repetido en el archivo', 'e.pieza_duplicada': 'ya existe una pieza con ese ID',
  'e.conflicto': 'Los datos cambiaron mientras trabajaba. Actualice la página y repita.', 'e.pieza_en_transito': 'pieza en tránsito con una guía', 'e.pieza_en_borrador': 'La pieza está en un borrador de guía. Quítela de allí primero.',
  'e.modificada': 'la pieza fue modificada por otra persona; actualice la página', 'e.no_existe': 'pieza no encontrada', 'e.no_esta_en_origen': 'la pieza no está en el origen',
  'e.cantidad_invalida': 'indique una cantidad mayor que cero', 'e.cantidad_excede': 'supera la cantidad disponible', 'e.demasiadas_lineas': 'demasiadas líneas', 'e.demasiadas_piezas': 'Demasiadas piezas en una sola operación.',
  'e.igual_origen': 'es igual al origen', 'e.ubicacion_pendiente': 'no se puede usar una ubicación sin confirmar', 'e.estado_no_valido_destino': 'ese estado no es válido en el destino',
  'e.formato_numero': 'formato: 001-001-0000123', 'e.numero_duplicado': 'Ese número de guía ya fue usado', 'e.estado_guia': 'La guía ya está en otro estado. Actualice la página.',
  'e.hay_guias_emitidas': 'Hay guías en tránsito. Recíbalas o anúlelas primero.', 'e.falta_confirmacion': 'Confirme el reemplazo de los datos.', 'e.sin_piezas': 'No hay piezas seleccionadas.',
  'e.sin_cambios': 'Nada que cambiar: indique un estado o una ubicación.', 'e.catalogo_duplicado': 'Ese valor ya existe.', 'e.catalogo_en_uso': 'El valor está en uso; no se puede eliminar.',
  'e.catalogo_fijo': 'Este valor no se puede eliminar.', 'e.tres_digitos': 'exactamente 3 dígitos', 'e.entero_positivo': 'entero mayor que cero', 'e.json_invalido': 'Solicitud no válida.',
  'e.no_encontrado': 'No encontrado.', 'e.error_interno': 'Error del servidor. La acción no se realizó.', 'e.red': 'Sin conexión con el servidor. La acción no se realizó.',
  'e.archivo_ilegible': 'No se pudo leer el archivo. Se necesita un Excel (.xlsx).', 'e.archivo_grande': 'El archivo supera los 20 MB.', 'e.faltan_columnas': 'Faltan columnas obligatorias en el archivo:', 'e.sin_filas': 'El archivo no tiene filas con datos.',
}

export const DICT = { ru: RU, es: ES }

const store = typeof localStorage === 'undefined' ? null : localStorage
let current = null

export function lang() {
  if (current) return current
  const saved = store && store.getItem('inv_lang')
  if (saved && DICT[saved]) current = saved
  else current = typeof navigator !== 'undefined' && /^es/i.test(navigator.language || '') ? 'es' : 'ru'
  return current
}
export function setLang(l) {
  if (!DICT[l]) return
  current = l
  if (store) store.setItem('inv_lang', l)
}

/** Text for a key; {name} placeholders are filled from params. An unknown key is shown as is, so it is easy to spot. */
export function t(key, params) {
  const s = DICT[lang()][key] ?? key
  return params ? s.replace(/\{(\w+)\}/g, (m, k) => (k in params ? String(params[k]) : m)) : s
}
