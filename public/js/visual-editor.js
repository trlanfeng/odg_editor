const VisualEditor = {
    container: null,
    canvas: null,
    frames: [],
    pageSize: { width: 0, height: 0 },
    scale: 30,
    selectedFrame: null,
    isDragging: false,
    dragStart: null,
    dragOffset: null,
    mode: 'select',
    onSelect: null,
    onPositionChange: null,

    init(container, onSelect, onPositionChange) {
        this.container = container;
        this.onSelect = onSelect;
        this.onPositionChange = onPositionChange;

        document.getElementById('btn-visual-refresh').addEventListener('click', () => this.loadFrames());
        document.getElementById('btn-visual-fit').addEventListener('click', () => this.fitToView());
        document.getElementById('btn-mode-select').addEventListener('click', () => this.setMode('select'));
        document.getElementById('btn-mode-move').addEventListener('click', () => this.setMode('move'));

        document.addEventListener('keydown', (e) => this.handleKeyDown(e));
    },

    setMode(mode) {
        this.mode = mode;
        document.getElementById('btn-mode-select').classList.toggle('active', mode === 'select');
        document.getElementById('btn-mode-move').classList.toggle('active', mode === 'move');
        document.getElementById('visual-mode-info').textContent = `Mode: ${mode === 'select' ? 'Select' : 'Move'}`;
        
        if (this.canvas) {
            this.canvas.style.cursor = mode === 'select' ? 'default' : 'grab';
        }
    },

    async loadFrames() {
        try {
            const data = await API.getVisualFrames();
            if (data.error) {
                showNotification(data.error, 'error');
                return;
            }

            this.frames = data.frames || [];
            this.pageSize = data.pageSize || { width: 0, height: 0 };
            
            this.render();
        } catch (err) {
            showNotification(`Error loading frames: ${err.message}`, 'error');
        }
    },

    render() {
        this.container.innerHTML = '';

        if (this.frames.length === 0) {
            this.container.innerHTML = '<div class="visual-editor-hint">No draw:frame elements found</div>';
            return;
        }

        if (this.pageSize.width <= 0 || this.pageSize.height <= 0) {
            this.container.innerHTML = '<div class="visual-editor-hint">Invalid page size</div>';
            return;
        }

        const svgNS = 'http://www.w3.org/2000/svg';
        const containerRect = this.container.getBoundingClientRect();
        const padding = 40;
        const availWidth = containerRect.width - padding;
        const availHeight = containerRect.height - padding;
        
        const scaleX = availWidth / this.pageSize.width;
        const scaleY = availHeight / this.pageSize.height;
        this.scale = Math.min(scaleX, scaleY);
        
        const widthPx = this.pageSize.width * this.scale;
        const heightPx = this.pageSize.height * this.scale;

        const svg = document.createElementNS(svgNS, 'svg');
        svg.setAttribute('class', 'visual-editor-canvas');
        svg.setAttribute('width', widthPx);
        svg.setAttribute('height', heightPx);
        svg.setAttribute('viewBox', `0 0 ${this.pageSize.width} ${this.pageSize.height}`);
        svg.style.cursor = this.mode === 'select' ? 'default' : 'grab';

        this.drawGrid(svg, svgNS);

        this.frames.forEach((frame, idx) => {
            this.drawFrame(svg, svgNS, frame, idx);
        });

        this.canvas = svg;
        this.container.appendChild(svg);

        this.bindCanvasEvents();
    },

    drawGrid(svg, svgNS) {
        const gridGroup = document.createElementNS(svgNS, 'g');
        gridGroup.setAttribute('class', 'grid');

        for (let x = 0; x <= this.pageSize.width; x++) {
            const line = document.createElementNS(svgNS, 'line');
            line.setAttribute('x1', x);
            line.setAttribute('y1', 0);
            line.setAttribute('x2', x);
            line.setAttribute('y2', this.pageSize.height);
            line.setAttribute('class', x % 5 === 0 ? 'grid-line-major' : 'grid-line');
            gridGroup.appendChild(line);
        }

        for (let y = 0; y <= this.pageSize.height; y++) {
            const line = document.createElementNS(svgNS, 'line');
            line.setAttribute('x1', 0);
            line.setAttribute('y1', y);
            line.setAttribute('x2', this.pageSize.width);
            line.setAttribute('y2', y);
            line.setAttribute('class', y % 5 === 0 ? 'grid-line-major' : 'grid-line');
            gridGroup.appendChild(line);
        }

        svg.appendChild(gridGroup);
    },

    drawFrame(svg, svgNS, frame, idx) {
        const rect = document.createElementNS(svgNS, 'rect');
        rect.setAttribute('x', frame.x);
        rect.setAttribute('y', frame.y);
        rect.setAttribute('width', frame.width);
        rect.setAttribute('height', frame.height);
        rect.setAttribute('class', 'frame-rect');
        rect.setAttribute('data-path', frame.path);
        rect.setAttribute('data-index', idx);

        if (this.selectedFrame && this.selectedFrame.path === frame.path) {
            rect.classList.add('selected');
        }

        if (this.mode === 'select') {
            rect.style.cursor = 'pointer';
        } else {
            rect.style.cursor = (this.selectedFrame && this.selectedFrame.path === frame.path) ? 'grab' : 'default';
        }

        svg.appendChild(rect);

        const label = document.createElementNS(svgNS, 'text');
        label.setAttribute('x', frame.x + 0.1);
        label.setAttribute('y', frame.y + 0.3);
        label.setAttribute('class', 'frame-label');
        label.textContent = `#${idx}`;
        svg.appendChild(label);
    },

    bindCanvasEvents() {
        if (!this.canvas) return;

        this.canvas.addEventListener('mousedown', (e) => this.handleMouseDown(e));
        this.canvas.addEventListener('mousemove', (e) => this.handleMouseMove(e));
        this.canvas.addEventListener('mouseup', (e) => this.handleMouseUp(e));
        this.canvas.addEventListener('mouseleave', (e) => this.handleMouseUp(e));

        this.canvas.setAttribute('tabindex', '0');
    },

    getSVGPoint(e) {
        const pt = this.canvas.createSVGPoint();
        pt.x = e.clientX;
        pt.y = e.clientY;
        return pt.matrixTransform(this.canvas.getScreenCTM().inverse());
    },

    handleMouseDown(e) {
        const target = e.target;

        if (this.mode === 'select') {
            if (target.classList.contains('frame-rect')) {
                const path = target.getAttribute('data-path');
                const frame = this.frames.find(f => f.path === path);
                if (frame) {
                    this.selectFrame(frame);
                }
            } else {
                this.selectFrame(null);
            }
        } else if (this.mode === 'move') {
            if (target.classList.contains('frame-rect')) {
                const path = target.getAttribute('data-path');
                const frame = this.frames.find(f => f.path === path);

                if (frame && this.selectedFrame && this.selectedFrame.path === frame.path) {
                    this.isDragging = true;
                    this.dragStart = this.getSVGPoint(e);
                    this.dragOffset = {
                        x: frame.x,
                        y: frame.y
                    };
                    target.classList.add('dragging');
                    target.style.cursor = 'grabbing';
                    this.container.classList.add('dragging');
                }
            }
        }
    },

    handleMouseMove(e) {
        const svgPoint = this.getSVGPoint(e);
        document.getElementById('visual-cursor-pos').textContent = 
            `X: ${svgPoint.x.toFixed(2)} Y: ${svgPoint.y.toFixed(2)}`;

        if (this.isDragging && this.selectedFrame) {
            const dx = svgPoint.x - this.dragStart.x;
            const dy = svgPoint.y - this.dragStart.y;

            let newX = this.dragOffset.x + dx;
            let newY = this.dragOffset.y + dy;

            newX = Math.max(0, Math.min(newX, this.pageSize.width - this.selectedFrame.width));
            newY = Math.max(0, Math.min(newY, this.pageSize.height - this.selectedFrame.height));

            this.selectedFrame.x = newX;
            this.selectedFrame.y = newY;

            this.updateFramePosition(this.selectedFrame);
        }
    },

    handleMouseUp(e) {
        if (this.isDragging && this.selectedFrame) {
            this.isDragging = false;

            const rect = this.canvas.querySelector(`.frame-rect[data-path="${this.selectedFrame.path}"]`);
            if (rect) {
                rect.classList.remove('dragging');
                rect.style.cursor = 'grab';
            }
            this.container.classList.remove('dragging');

            this.saveFramePosition(this.selectedFrame);
        }
    },

    handleKeyDown(e) {
        if (!this.selectedFrame) return;
        if (!this.canvas || !this.canvas.contains(document.activeElement)) return;

        const step = e.altKey ? 0.01 : 0.1;
        let handled = false;

        switch (e.key) {
            case 'ArrowLeft':
                this.selectedFrame.x = Math.max(0, this.selectedFrame.x - step);
                handled = true;
                break;
            case 'ArrowRight':
                this.selectedFrame.x = Math.min(this.pageSize.width - this.selectedFrame.width, this.selectedFrame.x + step);
                handled = true;
                break;
            case 'ArrowUp':
                this.selectedFrame.y = Math.max(0, this.selectedFrame.y - step);
                handled = true;
                break;
            case 'ArrowDown':
                this.selectedFrame.y = Math.min(this.pageSize.height - this.selectedFrame.height, this.selectedFrame.y + step);
                handled = true;
                break;
        }

        if (handled) {
            e.preventDefault();
            this.updateFramePosition(this.selectedFrame);
            this.saveFramePosition(this.selectedFrame);
        }
    },

    updateFramePosition(frame) {
        const rect = this.canvas.querySelector(`.frame-rect[data-path="${frame.path}"]`);
        if (!rect) return;

        rect.setAttribute('x', frame.x);
        rect.setAttribute('y', frame.y);

        const idx = this.frames.indexOf(frame);
        const labels = this.canvas.querySelectorAll('.frame-label');
        if (labels[idx]) {
            labels[idx].setAttribute('x', frame.x + 0.1);
            labels[idx].setAttribute('y', frame.y + 0.3);
        }

        document.getElementById('visual-selected-info').textContent = 
            `Selected: #${idx} X:${frame.x.toFixed(2)} Y:${frame.y.toFixed(2)}`;
    },

    selectFrame(frame) {
        const prevSelected = this.canvas?.querySelector('.frame-rect.selected');
        if (prevSelected) prevSelected.classList.remove('selected');

        this.selectedFrame = frame;

        if (frame) {
            const rect = this.canvas.querySelector(`.frame-rect[data-path="${frame.path}"]`);
            if (rect) {
                rect.classList.add('selected');
                if (this.mode === 'move') {
                    rect.style.cursor = 'grab';
                }
            }

            const idx = this.frames.indexOf(frame);
            document.getElementById('visual-selected-info').textContent = 
                `Selected: #${idx} X:${frame.x.toFixed(2)} Y:${frame.y.toFixed(2)}`;

            if (this.onSelect) {
                this.onSelect(frame.path);
            }
        } else {
            document.getElementById('visual-selected-info').textContent = 'No selection';
        }
    },

    async saveFramePosition(frame) {
        const xValue = `${frame.x.toFixed(3)}cm`;
        const yValue = `${frame.y.toFixed(3)}cm`;

        try {
            const result = await API.updateNode(frame.path, {
                attributes: {
                    'svg:x': xValue,
                    'svg:y': yValue
                }
            });

            if (result.error) {
                showNotification(result.error, 'error');
            } else {
                if (this.onPositionChange) {
                    this.onPositionChange(frame.path, frame.x, frame.y);
                }
            }
        } catch (err) {
            showNotification(`Error saving position: ${err.message}`, 'error');
        }
    },

    fitToView() {
        if (!this.canvas) return;

        const containerRect = this.container.getBoundingClientRect();
        const padding = 40;
        const availWidth = containerRect.width - padding;
        const availHeight = containerRect.height - padding;

        const scaleX = availWidth / this.pageSize.width;
        const scaleY = availHeight / this.pageSize.height;

        this.scale = Math.min(scaleX, scaleY);
        this.render();
    },

    highlightFrame(path) {
        this.selectFrame(this.frames.find(f => f.path === path) || null);
    },

    refresh() {
        this.loadFrames();
    }
};
