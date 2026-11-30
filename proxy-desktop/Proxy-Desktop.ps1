
param(
    [switch]$ConnectAfterElevate,
    [ValidateSet('global','per_app','tun')][string]$StartupAccessMode,
    [ValidateSet('split','chain','tyty','direct')][string]$StartupRoutePolicy,
    [string]$StartupNode64,
    [switch]$NoAutoSyncGcp
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms,System.Drawing

if (-not ('ProxyUiNative' -as [type])) {
    $uiSource = @'
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Windows.Forms;

public static class ProxyUiNative {
    public static float Scale = 1f;
    public static Color Canvas = Color.FromArgb(13, 19, 27);
    public static Color Card = Color.FromArgb(20, 29, 41);
    public static Color Recessed = Color.FromArgb(15, 23, 34);
    public static Color Hairline = Color.FromArgb(34, 48, 68);
    public static Color HoverLine = Color.FromArgb(52, 71, 95);
    public static Color Hover = Color.FromArgb(28, 41, 59);
    public static Color Active = Color.FromArgb(29, 44, 63);
    public static Color Ink = Color.FromArgb(241, 245, 249);
    public static Color Secondary = Color.FromArgb(148, 163, 184);
    public static Color Muted = Color.FromArgb(100, 116, 139);
    public static Color Accent = Color.FromArgb(52, 211, 153);
    public static Color AccentInk = Color.FromArgb(6, 32, 22);
    public static Color AccentLine = Color.FromArgb(39, 128, 98);
    public static Color Danger = Color.FromArgb(248, 113, 113);
    public static Color Warning = Color.FromArgb(251, 191, 36);
    public static Color Info = Color.FromArgb(96, 165, 250);
    public static Color HeaderFill = Color.FromArgb(16, 24, 36);
    public static Color Zebra = Color.FromArgb(23, 34, 49);
    public static Color RowSelected = Color.FromArgb(31, 48, 68);

    [DllImport("dwmapi.dll")] private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attribute, ref int value, int size);
    [DllImport("user32.dll")] private static extern bool SetProcessDpiAwarenessContext(IntPtr value);
    [DllImport("user32.dll")] private static extern bool SetProcessDPIAware();
    [DllImport("uxtheme.dll", CharSet = CharSet.Unicode)] private static extern int SetWindowTheme(IntPtr hwnd, string app, string idList);
    [DllImport("user32.dll")] private static extern IntPtr SendMessage(IntPtr hwnd, int msg, IntPtr wParam, IntPtr lParam);

    public static void EnableDpiAwareness() {
        try { if (SetProcessDpiAwarenessContext(new IntPtr(-4))) return; } catch { }
        try { SetProcessDPIAware(); } catch { }
    }
    public static void UseDarkTitleBar(IntPtr hwnd) {
        try {
            int on = 1;
            if (DwmSetWindowAttribute(hwnd, 20, ref on, 4) != 0) DwmSetWindowAttribute(hwnd, 19, ref on, 4);
        } catch { }
    }
    public static void UseDarkScrollBars(Control control) {
        try { SetWindowTheme(control.Handle, "DarkMode_Explorer", null); } catch { }
    }
    public static void UseDarkHeader(ListView view) {
        try {
            IntPtr header = SendMessage(view.Handle, 0x101F, IntPtr.Zero, IntPtr.Zero);
            if (header != IntPtr.Zero) SetWindowTheme(header, "DarkMode_ItemsView", null);
        } catch { }
    }
    public static void EnableDoubleBuffer(Control control) {
        PropertyInfo property = typeof(Control).GetProperty("DoubleBuffered", BindingFlags.Instance | BindingFlags.NonPublic);
        if (property != null) property.SetValue(control, true, null);
    }
    public static int Px(float value) { return (int)Math.Round(value * Scale); }
    public static Color Mix(Color a, Color b, float t) {
        return Color.FromArgb(255, (int)(a.R + (b.R - a.R) * t), (int)(a.G + (b.G - a.G) * t), (int)(a.B + (b.B - a.B) * t));
    }
    public static Color BackOf(Control control) { return control.Parent != null ? control.Parent.BackColor : control.BackColor; }
    public static GraphicsPath RoundRect(RectangleF r, float radius) {
        GraphicsPath path = new GraphicsPath();
        float d = Math.Min(radius * 2f, Math.Min(r.Width, r.Height));
        if (d <= 1f) { path.AddRectangle(r); return path; }
        path.AddArc(r.X, r.Y, d, d, 180, 90);
        path.AddArc(r.Right - d, r.Y, d, d, 270, 90);
        path.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90);
        path.AddArc(r.X, r.Bottom - d, d, d, 90, 90);
        path.CloseFigure();
        return path;
    }
    public static void FillRound(Graphics g, Rectangle b, float radius, Color fill, Color border) {
        if (b.Width <= 0 || b.Height <= 0) return;
        SmoothingMode old = g.SmoothingMode;
        g.SmoothingMode = SmoothingMode.AntiAlias;
        bool edge = border.A > 0;
        RectangleF r = edge ? new RectangleF(b.X + 0.5f, b.Y + 0.5f, b.Width - 1f, b.Height - 1f) : new RectangleF(b.X, b.Y, b.Width, b.Height);
        using (GraphicsPath path = RoundRect(r, radius)) {
            if (fill.A > 0) using (SolidBrush brush = new SolidBrush(fill)) g.FillPath(brush, path);
            if (edge) using (Pen pen = new Pen(border, 1f)) g.DrawPath(pen, path);
        }
        g.SmoothingMode = old;
    }
    public static void DrawText(Graphics g, string text, Font font, Rectangle r, Color color, TextFormatFlags extra) {
        TextRenderer.DrawText(g, text, font, r, color,
            TextFormatFlags.SingleLine | TextFormatFlags.VerticalCenter | TextFormatFlags.EndEllipsis | TextFormatFlags.NoPrefix | extra);
    }
    public static Color Semantic(string text) {
        if (string.IsNullOrEmpty(text)) return Color.Empty;
        if (text.Contains("\u9ad8\u98ce\u9669") || text.Contains("\u62e6\u622a")) return Danger;
        if (text.Contains("\u4e2d\u98ce\u9669") || text.Contains("\u4e00\u822c")) return Warning;
        if (text.Contains("Tyty \u2192 GCP")) return Accent;
        if (text.Contains("\u4ec5 Tyty")) return Info;
        if (text.Contains("\u672c\u673a\u76f4\u8fde")) return Secondary;
        if (text.Contains("\u826f\u597d") || text.Contains("\u6781\u4f73") || text == "\u542f\u7528") return Accent;
        if (text == "\u505c\u7528") return Muted;
        return Color.Empty;
    }
}

public class UiPanel : Panel {
    private bool focusWithin;
    public Color Border { get; set; }
    public Color FocusBorder { get; set; }
    public int Radius { get; set; }
    public UiPanel() {
        SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.UserPaint | ControlStyles.ResizeRedraw, true);
        BackColor = ProxyUiNative.Card;
        Border = ProxyUiNative.Hairline;
        FocusBorder = Color.Empty;
        Radius = ProxyUiNative.Px(10);
    }
    protected override void OnControlAdded(ControlEventArgs e) {
        base.OnControlAdded(e);
        e.Control.Enter += delegate { if (FocusBorder.A > 0) { focusWithin = true; Invalidate(); } };
        e.Control.Leave += delegate { if (FocusBorder.A > 0) { focusWithin = false; Invalidate(); } };
    }
    protected override void OnPaintBackground(PaintEventArgs e) {
        e.Graphics.Clear(ProxyUiNative.BackOf(this));
        Color edge = focusWithin && FocusBorder.A > 0 ? FocusBorder : Border;
        ProxyUiNative.FillRound(e.Graphics, ClientRectangle, Radius, BackColor, edge);
    }
}

public class UiButton : Button {
    private bool hover, down;
    public Color Fill { get; set; }
    public Color HoverFill { get; set; }
    public Color PressFill { get; set; }
    public Color Border { get; set; }
    public Color TextColor { get; set; }
    public int Radius { get; set; }
    public UiButton() {
        SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.ResizeRedraw, true);
        FlatStyle = FlatStyle.Flat;
        FlatAppearance.BorderSize = 0;
        Cursor = Cursors.Hand;
        UseMnemonic = false;
        Fill = ProxyUiNative.Hover; HoverFill = ProxyUiNative.Active; PressFill = ProxyUiNative.Active;
        Border = ProxyUiNative.Hairline; TextColor = ProxyUiNative.Ink; Radius = ProxyUiNative.Px(7);
    }
    protected override void OnMouseEnter(EventArgs e) { hover = true; Invalidate(); base.OnMouseEnter(e); }
    protected override void OnMouseLeave(EventArgs e) { hover = false; down = false; Invalidate(); base.OnMouseLeave(e); }
    protected override void OnMouseDown(MouseEventArgs e) { if (e.Button == MouseButtons.Left) { down = true; Invalidate(); } base.OnMouseDown(e); }
    protected override void OnMouseUp(MouseEventArgs e) { down = false; Invalidate(); base.OnMouseUp(e); }
    protected override void OnEnabledChanged(EventArgs e) { base.OnEnabledChanged(e); Invalidate(); }
    protected override void OnTextChanged(EventArgs e) { base.OnTextChanged(e); Invalidate(); }
    protected override void OnPaint(PaintEventArgs e) {
        Graphics g = e.Graphics;
        Color back = ProxyUiNative.BackOf(this);
        g.Clear(back);
        Color fill = !Enabled ? ProxyUiNative.Mix(back, Fill, 0.38f) : down ? PressFill : hover ? HoverFill : Fill;
        Color edge = Border.A == 0 ? Color.Empty : Enabled ? Border : ProxyUiNative.Mix(back, Border, 0.5f);
        Color text = Enabled ? TextColor : ProxyUiNative.Mix(back, TextColor, 0.42f);
        ProxyUiNative.FillRound(g, ClientRectangle, Radius, fill, edge);
        if (Focused && ShowFocusCues && Enabled) {
            Rectangle ring = Rectangle.Inflate(ClientRectangle, -2, -2);
            ProxyUiNative.FillRound(g, ring, Math.Max(2, Radius - 2), Color.Empty, ProxyUiNative.Mix(fill, ProxyUiNative.Ink, 0.45f));
        }
        ProxyUiNative.DrawText(g, Text, Font, ClientRectangle, text, TextFormatFlags.HorizontalCenter);
    }
}

public class UiCheck : CheckBox {
    private bool hover;
    public UiCheck() {
        SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.ResizeRedraw, true);
        Cursor = Cursors.Hand;
    }
    protected override void OnMouseEnter(EventArgs e) { hover = true; Invalidate(); base.OnMouseEnter(e); }
    protected override void OnMouseLeave(EventArgs e) { hover = false; Invalidate(); base.OnMouseLeave(e); }
    protected override void OnEnabledChanged(EventArgs e) { base.OnEnabledChanged(e); Invalidate(); }
    protected override void OnCheckedChanged(EventArgs e) { base.OnCheckedChanged(e); Invalidate(); }
    protected override void OnPaint(PaintEventArgs e) {
        Graphics g = e.Graphics;
        Color back = BackColor;
        g.Clear(back);
        int box = ProxyUiNative.Px(18);
        Rectangle r = new Rectangle(0, (Height - box) / 2, box, box);
        if (Checked) {
            ProxyUiNative.FillRound(g, r, ProxyUiNative.Px(5), Enabled ? ProxyUiNative.Accent : ProxyUiNative.Mix(back, ProxyUiNative.Accent, 0.38f), Color.Empty);
            g.SmoothingMode = SmoothingMode.AntiAlias;
            using (Pen pen = new Pen(ProxyUiNative.AccentInk, Math.Max(2f, 2f * ProxyUiNative.Scale))) {
                pen.StartCap = LineCap.Round; pen.EndCap = LineCap.Round; pen.LineJoin = LineJoin.Round;
                g.DrawLines(pen, new PointF[] {
                    new PointF(r.X + box * 0.27f, r.Y + box * 0.52f),
                    new PointF(r.X + box * 0.44f, r.Y + box * 0.69f),
                    new PointF(r.X + box * 0.75f, r.Y + box * 0.34f) });
            }
        } else {
            Color edge = hover && Enabled ? ProxyUiNative.Secondary : ProxyUiNative.HoverLine;
            ProxyUiNative.FillRound(g, r, ProxyUiNative.Px(5), ProxyUiNative.Recessed, edge);
        }
        Rectangle tr = new Rectangle(box + ProxyUiNative.Px(8), 0, Width - box - ProxyUiNative.Px(8), Height);
        ProxyUiNative.DrawText(g, Text, Font, tr, Enabled ? ForeColor : ProxyUiNative.Muted, TextFormatFlags.Left);
    }
}

public class UiCombo : ComboBox {
    private bool hover;
    public UiCombo() {
        DrawMode = DrawMode.OwnerDrawFixed;
        DropDownStyle = ComboBoxStyle.DropDownList;
        FlatStyle = FlatStyle.Flat;
        BackColor = ProxyUiNative.Recessed;
        ForeColor = ProxyUiNative.Ink;
        IntegralHeight = false;
        MaxDropDownItems = 12;
    }
    protected override void OnHandleCreated(EventArgs e) { base.OnHandleCreated(e); ProxyUiNative.UseDarkScrollBars(this); }
    protected override void OnMouseEnter(EventArgs e) { hover = true; Invalidate(); base.OnMouseEnter(e); }
    protected override void OnMouseLeave(EventArgs e) { hover = false; Invalidate(); base.OnMouseLeave(e); }
    protected override void OnGotFocus(EventArgs e) { base.OnGotFocus(e); Invalidate(); }
    protected override void OnLostFocus(EventArgs e) { base.OnLostFocus(e); Invalidate(); }
    protected override void OnDropDown(EventArgs e) { base.OnDropDown(e); Invalidate(); }
    protected override void OnDropDownClosed(EventArgs e) { base.OnDropDownClosed(e); Invalidate(); }
    protected override void OnEnabledChanged(EventArgs e) { base.OnEnabledChanged(e); Invalidate(); }
    protected override void OnDrawItem(DrawItemEventArgs e) {
        Graphics g = e.Graphics;
        bool edit = (e.State & DrawItemState.ComboBoxEdit) != 0;
        bool selected = !edit && (e.State & DrawItemState.Selected) != 0;
        using (SolidBrush brush = new SolidBrush(selected ? ProxyUiNative.RowSelected : BackColor)) g.FillRectangle(brush, e.Bounds);
        if (e.Index < 0 || e.Index >= Items.Count) return;
        Color fc = !Enabled ? ProxyUiNative.Muted : (edit || selected) ? ProxyUiNative.Ink : ProxyUiNative.Secondary;
        int pad = ProxyUiNative.Px(edit ? 7 : 10);
        Rectangle r = new Rectangle(e.Bounds.X + pad, e.Bounds.Y, e.Bounds.Width - pad - ProxyUiNative.Px(4), e.Bounds.Height);
        ProxyUiNative.DrawText(g, GetItemText(Items[e.Index]), Font, r, fc, TextFormatFlags.Left);
    }
    protected override void WndProc(ref Message m) {
        base.WndProc(ref m);
        if (m.Msg == 0x000F && IsHandleCreated) {
            using (Graphics g = Graphics.FromHwnd(Handle)) PaintFrame(g);
        } else if ((m.Msg == 0x0317 || m.Msg == 0x0318) && m.WParam != IntPtr.Zero) {
            using (Graphics g = Graphics.FromHdc(m.WParam)) PaintFrame(g);
        }
    }
    private void PaintFrame(Graphics g) {
        Rectangle r = ClientRectangle;
        if (r.Width <= 2 || r.Height <= 2) return;
        int arrow = ProxyUiNative.Px(30);
        int mask = Math.Max(4, ProxyUiNative.Px(4));
        using (SolidBrush fill = new SolidBrush(BackColor)) {
            g.FillRectangle(fill, r.Right - arrow, 0, arrow, r.Height);
            g.FillRectangle(fill, 0, 0, r.Width, mask);
            g.FillRectangle(fill, 0, r.Height - mask, r.Width, mask);
            g.FillRectangle(fill, 0, 0, mask, r.Height);
        }
        float radius = ProxyUiNative.Px(7);
        using (GraphicsPath path = ProxyUiNative.RoundRect(new RectangleF(0.5f, 0.5f, r.Width - 1f, r.Height - 1f), radius))
        using (Region outside = new Region(r)) {
            outside.Exclude(path);
            using (SolidBrush back = new SolidBrush(ProxyUiNative.BackOf(this))) g.FillRegion(back, outside);
            g.SmoothingMode = SmoothingMode.AntiAlias;
            Color edge = !Enabled ? ProxyUiNative.Hairline : (Focused || DroppedDown) ? ProxyUiNative.AccentLine : hover ? ProxyUiNative.HoverLine : ProxyUiNative.Hairline;
            using (Pen pen = new Pen(edge, 1f)) g.DrawPath(pen, path);
        }
        float cx = r.Right - arrow / 2f - ProxyUiNative.Px(1), cy = r.Height / 2f, s = ProxyUiNative.Px(4);
        using (Pen pen = new Pen(Enabled ? ProxyUiNative.Secondary : ProxyUiNative.Muted, Math.Max(1.5f, 1.5f * ProxyUiNative.Scale))) {
            pen.StartCap = LineCap.Round; pen.EndCap = LineCap.Round; pen.LineJoin = LineJoin.Round;
            g.DrawLines(pen, new PointF[] { new PointF(cx - s, cy - s / 2f), new PointF(cx, cy + s / 2f), new PointF(cx + s, cy - s / 2f) });
        }
    }
}

public class UiTextBox : TextBox {
    private string placeholder = string.Empty;
    public string Placeholder { get { return placeholder; } set { placeholder = value ?? string.Empty; Invalidate(); } }
    protected override void OnTextChanged(EventArgs e) { base.OnTextChanged(e); Invalidate(); }
    protected override void OnGotFocus(EventArgs e) { base.OnGotFocus(e); Invalidate(); }
    protected override void OnLostFocus(EventArgs e) { base.OnLostFocus(e); Invalidate(); }
    protected override void WndProc(ref Message m) {
        base.WndProc(ref m);
        if ((m.Msg == 0x000F || m.Msg == 0x0318) && !Multiline && TextLength == 0 && !Focused && !string.IsNullOrEmpty(placeholder)) {
            Graphics g = m.Msg == 0x0318 && m.WParam != IntPtr.Zero ? Graphics.FromHdc(m.WParam) : Graphics.FromHwnd(Handle);
            try {
                ProxyUiNative.DrawText(g, placeholder, Font, ClientRectangle, ProxyUiNative.Muted, TextFormatFlags.Left);
            } finally { g.Dispose(); }
        }
    }
}

public class UiListBox : ListBox {
    public UiListBox() {
        DrawMode = DrawMode.OwnerDrawFixed;
        BorderStyle = BorderStyle.None;
        IntegralHeight = false;
        BackColor = ProxyUiNative.Recessed;
        ForeColor = ProxyUiNative.Ink;
    }
    protected override void OnHandleCreated(EventArgs e) { base.OnHandleCreated(e); ProxyUiNative.UseDarkScrollBars(this); }
    protected override void OnDrawItem(DrawItemEventArgs e) {
        if (e.Index < 0 || e.Index >= Items.Count) return;
        bool selected = (e.State & DrawItemState.Selected) != 0;
        using (SolidBrush brush = new SolidBrush(selected ? ProxyUiNative.RowSelected : BackColor)) e.Graphics.FillRectangle(brush, e.Bounds);
        if (selected) using (SolidBrush bar = new SolidBrush(ProxyUiNative.Accent))
            e.Graphics.FillRectangle(bar, e.Bounds.X, e.Bounds.Y + ProxyUiNative.Px(5), Math.Max(2, ProxyUiNative.Px(2)), e.Bounds.Height - ProxyUiNative.Px(10));
        Rectangle r = new Rectangle(e.Bounds.X + ProxyUiNative.Px(12), e.Bounds.Y, e.Bounds.Width - ProxyUiNative.Px(14), e.Bounds.Height);
        ProxyUiNative.DrawText(e.Graphics, GetItemText(Items[e.Index]), Font, r, selected ? ProxyUiNative.Ink : ProxyUiNative.Secondary, TextFormatFlags.Left);
    }
}

public class UiListView : ListView {
    private int hot = -1;
    public int MonoColumn = -1;
    public Font MonoFont;
    public Font HeaderFont;
    public UiListView() {
        OwnerDraw = true;
        DoubleBuffered = true;
        View = View.Details;
        FullRowSelect = true;
        MultiSelect = false;
        BorderStyle = BorderStyle.None;
        HeaderStyle = ColumnHeaderStyle.Nonclickable;
        BackColor = ProxyUiNative.Card;
        ForeColor = ProxyUiNative.Ink;
    }
    public void SetRowHeight(int height) {
        ImageList list = new ImageList();
        list.ImageSize = new Size(1, Math.Max(16, height));
        SmallImageList = list;
    }
    public void FitLastColumn() {
        if (Columns.Count == 0 || !IsHandleCreated) return;
        int used = 0;
        for (int i = 0; i < Columns.Count - 1; i++) used += Columns[i].Width;
        int width = ClientSize.Width - used;
        if (width > ProxyUiNative.Px(48) && Columns[Columns.Count - 1].Width != width) Columns[Columns.Count - 1].Width = width;
    }
    protected override void OnHandleCreated(EventArgs e) {
        base.OnHandleCreated(e);
        ProxyUiNative.UseDarkScrollBars(this);
        ProxyUiNative.UseDarkHeader(this);
        FitLastColumn();
    }
    protected override void OnResize(EventArgs e) { base.OnResize(e); FitLastColumn(); }
    protected override void OnMouseMove(MouseEventArgs e) {
        base.OnMouseMove(e);
        ListViewItem item = GetItemAt(e.X, e.Y);
        SetHot(item == null ? -1 : item.Index);
    }
    protected override void OnMouseLeave(EventArgs e) { base.OnMouseLeave(e); SetHot(-1); }
    private void SetHot(int index) {
        if (index == hot) return;
        int old = hot;
        hot = index;
        if (old >= 0 && old < Items.Count) Invalidate(Items[old].Bounds);
        if (index >= 0 && index < Items.Count) Invalidate(Items[index].Bounds);
    }
    protected override void OnItemSelectionChanged(ListViewItemSelectionChangedEventArgs e) {
        base.OnItemSelectionChanged(e);
        if (e.Item != null) Invalidate(e.Item.Bounds);
    }
    protected override void WndProc(ref Message m) {
        if (m.Msg == 0x0014 && m.WParam != IntPtr.Zero) {
            using (Graphics g = Graphics.FromHdc(m.WParam))
            using (SolidBrush fill = new SolidBrush(BackColor)) {
                g.FillRectangle(fill, ClientRectangle);
            }
            m.Result = (IntPtr)1;
            return;
        }
        base.WndProc(ref m);
        if ((m.Msg == 0x000F || m.Msg == 0x0318) && IsHandleCreated) {
            int top = Items.Count > 0 ? Items[Items.Count - 1].Bounds.Bottom : ProxyUiNative.Px(28);
            if (top < ClientSize.Height) {
                Graphics g = m.Msg == 0x0318 && m.WParam != IntPtr.Zero ? Graphics.FromHdc(m.WParam) : Graphics.FromHwnd(Handle);
                try {
                    using (SolidBrush fill = new SolidBrush(BackColor)) {
                        g.FillRectangle(fill, 0, top, ClientSize.Width, ClientSize.Height - top);
                    }
                } finally { g.Dispose(); }
            }
        }
    }
    protected override void OnDrawColumnHeader(DrawListViewColumnHeaderEventArgs e) {
        Graphics g = e.Graphics;
        using (SolidBrush fill = new SolidBrush(ProxyUiNative.HeaderFill)) g.FillRectangle(fill, e.Bounds.Left, e.Bounds.Top, e.Bounds.Width + 1, e.Bounds.Height);
        using (SolidBrush line = new SolidBrush(ProxyUiNative.Hairline)) g.FillRectangle(line, e.Bounds.Left, e.Bounds.Bottom - 1, e.Bounds.Width + 1, 1);
        Rectangle r = new Rectangle(e.Bounds.X + ProxyUiNative.Px(12), e.Bounds.Y, e.Bounds.Width - ProxyUiNative.Px(16), e.Bounds.Height);
        ProxyUiNative.DrawText(g, e.Header.Text, HeaderFont != null ? HeaderFont : Font, r, ProxyUiNative.Secondary, TextFormatFlags.Left);
    }
    protected override void OnDrawItem(DrawListViewItemEventArgs e) { e.DrawDefault = false; }
    protected override void OnDrawSubItem(DrawListViewSubItemEventArgs e) {
        Graphics g = e.Graphics;
        int index = e.ItemIndex;
        Color bg = e.Item.Selected ? ProxyUiNative.RowSelected : index == hot ? ProxyUiNative.RowSelected : (index % 2 == 0 ? ProxyUiNative.Card : ProxyUiNative.Zebra);
        if (index == hot && !e.Item.Selected) bg = ProxyUiNative.Mix(ProxyUiNative.Zebra, ProxyUiNative.RowSelected, 0.7f);
        using (SolidBrush fill = new SolidBrush(bg)) g.FillRectangle(fill, e.Bounds);
        if (e.ColumnIndex == 0 && e.Item.Selected)
            using (SolidBrush bar = new SolidBrush(ProxyUiNative.Accent)) g.FillRectangle(bar, e.Bounds.X, e.Bounds.Y + ProxyUiNative.Px(6), Math.Max(2, ProxyUiNative.Px(2)), e.Bounds.Height - ProxyUiNative.Px(12));
        string text = e.SubItem != null ? e.SubItem.Text : string.Empty;
        Color color;
        if (e.Item.ForeColor != ForeColor && e.Item.ForeColor.A > 0) color = e.Item.ForeColor;
        else {
            color = ProxyUiNative.Semantic(text);
            if (color.IsEmpty) color = e.ColumnIndex == 0 ? ProxyUiNative.Ink : ProxyUiNative.Secondary;
        }
        Font font = e.ColumnIndex == MonoColumn && MonoFont != null ? MonoFont : Font;
        Rectangle r = new Rectangle(e.Bounds.X + ProxyUiNative.Px(12), e.Bounds.Y, e.Bounds.Width - ProxyUiNative.Px(16), e.Bounds.Height);
        ProxyUiNative.DrawText(g, text, font, r, color, TextFormatFlags.Left);
    }
}

public class UiTabBar : Control {
    private readonly List<string> tabs = new List<string>();
    private readonly List<Control> pages = new List<Control>();
    private int selected;
    private int hot = -1;
    public bool Pill { get; set; }
    public int LeftPad { get; set; }
    public event EventHandler SelectedIndexChanged;
    public UiTabBar() {
        SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.ResizeRedraw, true);
        Cursor = Cursors.Hand;
    }
    public void AddTab(string title, Control page) {
        tabs.Add(title);
        pages.Add(page);
        if (page != null) page.Visible = tabs.Count - 1 == selected;
        Invalidate();
    }
    public int SelectedIndex {
        get { return selected; }
        set {
            if (value < 0 || value >= tabs.Count || value == selected) return;
            selected = value;
            for (int i = 0; i < pages.Count; i++) if (pages[i] != null) pages[i].Visible = i == selected;
            Invalidate();
            if (SelectedIndexChanged != null) SelectedIndexChanged(this, EventArgs.Empty);
        }
    }
    public Control SelectedTab { get { return selected < pages.Count ? pages[selected] : null; } }
    private int TabWidth(int i) { return TextRenderer.MeasureText(tabs[i], Font).Width + ProxyUiNative.Px(28); }
    private Rectangle TabBounds(int i) {
        if (Pill) {
            int pad = ProxyUiNative.Px(3);
            int w = (Width - pad * 2) / Math.Max(1, tabs.Count);
            return new Rectangle(pad + w * i, pad, w, Height - pad * 2);
        }
        int x = LeftPad;
        for (int k = 0; k < i; k++) x += TabWidth(k);
        return new Rectangle(x, 0, TabWidth(i), Height);
    }
    private int HitTab(Point p) {
        for (int i = 0; i < tabs.Count; i++) if (TabBounds(i).Contains(p)) return i;
        return -1;
    }
    protected override void OnMouseMove(MouseEventArgs e) { base.OnMouseMove(e); int h = HitTab(e.Location); if (h != hot) { hot = h; Invalidate(); } }
    protected override void OnMouseLeave(EventArgs e) { base.OnMouseLeave(e); hot = -1; Invalidate(); }
    protected override void OnMouseDown(MouseEventArgs e) {
        base.OnMouseDown(e);
        if (e.Button == MouseButtons.Left) { int h = HitTab(e.Location); if (h >= 0) SelectedIndex = h; }
    }
    protected override void OnEnabledChanged(EventArgs e) { base.OnEnabledChanged(e); Invalidate(); }
    protected override void OnPaint(PaintEventArgs e) {
        Graphics g = e.Graphics;
        g.Clear(BackColor);
        if (Pill) ProxyUiNative.FillRound(g, ClientRectangle, ProxyUiNative.Px(8), ProxyUiNative.Recessed, ProxyUiNative.Hairline);
        else using (SolidBrush line = new SolidBrush(ProxyUiNative.Hairline)) g.FillRectangle(line, 0, Height - 1, Width, 1);
        for (int i = 0; i < tabs.Count; i++) {
            Rectangle r = TabBounds(i);
            bool on = i == selected;
            bool over = i == hot && Enabled && !on;
            Color text = !Enabled ? ProxyUiNative.Muted : on ? ProxyUiNative.Ink : over ? ProxyUiNative.Mix(ProxyUiNative.Secondary, ProxyUiNative.Ink, 0.6f) : ProxyUiNative.Secondary;
            if (Pill) {
                if (on) ProxyUiNative.FillRound(g, r, ProxyUiNative.Px(6), ProxyUiNative.Active, Color.FromArgb(46, 64, 88));
                else if (over) ProxyUiNative.FillRound(g, r, ProxyUiNative.Px(6), ProxyUiNative.Hover, Color.Empty);
            } else {
                if (over) {
                    Rectangle h = new Rectangle(r.X + ProxyUiNative.Px(4), r.Y + ProxyUiNative.Px(6), r.Width - ProxyUiNative.Px(8), r.Height - ProxyUiNative.Px(13));
                    ProxyUiNative.FillRound(g, h, ProxyUiNative.Px(6), ProxyUiNative.Hover, Color.Empty);
                }
                if (on) {
                    int barHeight = Math.Max(2, ProxyUiNative.Px(2));
                    Rectangle bar = new Rectangle(r.X + ProxyUiNative.Px(12), Height - barHeight, r.Width - ProxyUiNative.Px(24), barHeight);
                    ProxyUiNative.FillRound(g, bar, 1f, Enabled ? ProxyUiNative.Accent : ProxyUiNative.Muted, Color.Empty);
                }
                r = new Rectangle(r.X, r.Y, r.Width, r.Height - ProxyUiNative.Px(2));
            }
            ProxyUiNative.DrawText(g, tabs[i], Font, r, text, TextFormatFlags.HorizontalCenter);
        }
    }
}

public class UiProgress : Control {
    private double value;
    private double tick = -1;
    private Color bar = ProxyUiNative.Accent;
    public UiProgress() {
        SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.ResizeRedraw, true);
    }
    public double Value { get { return value; } set { this.value = Math.Max(0, Math.Min(1, value)); Invalidate(); } }
    public double Tick { get { return tick; } set { tick = value; Invalidate(); } }
    public Color BarColor { get { return bar; } set { bar = value; Invalidate(); } }
    protected override void OnPaint(PaintEventArgs e) {
        Graphics g = e.Graphics;
        g.Clear(BackColor);
        int trackHeight = Math.Max(6, Height - ProxyUiNative.Px(4));
        Rectangle track = new Rectangle(0, (Height - trackHeight) / 2, Width, trackHeight);
        ProxyUiNative.FillRound(g, track, trackHeight / 2f, ProxyUiNative.Recessed, ProxyUiNative.Hairline);
        if (value > 0) {
            int w = Math.Max(trackHeight, (int)Math.Round(Width * value));
            ProxyUiNative.FillRound(g, new Rectangle(0, track.Y, w, trackHeight), trackHeight / 2f, bar, Color.Empty);
        }
        if (tick > 0 && tick < 1) {
            int x = (int)Math.Round(Width * tick);
            using (SolidBrush mark = new SolidBrush(Color.FromArgb(210, ProxyUiNative.Ink)))
                g.FillRectangle(mark, x - 1, 0, Math.Max(2, ProxyUiNative.Px(2)), Height);
        }
    }
}

public class UiPill : Control {
    public int Radius { get; set; }
    public UiPill() {
        SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.ResizeRedraw, true);
        Radius = ProxyUiNative.Px(7);
    }
    protected override void OnTextChanged(EventArgs e) { base.OnTextChanged(e); Invalidate(); }
    protected override void OnForeColorChanged(EventArgs e) { base.OnForeColorChanged(e); Invalidate(); }
    protected override void OnPaint(PaintEventArgs e) {
        Graphics g = e.Graphics;
        Color back = BackColor;
        g.Clear(back);
        ProxyUiNative.FillRound(g, ClientRectangle, Radius, ProxyUiNative.Mix(back, ForeColor, 0.12f), ProxyUiNative.Mix(back, ForeColor, 0.32f));
        Rectangle r = Rectangle.Inflate(ClientRectangle, -ProxyUiNative.Px(8), 0);
        ProxyUiNative.DrawText(g, Text, Font, r, ForeColor, TextFormatFlags.HorizontalCenter);
    }
}
'@
    if ($PSVersionTable.PSEdition -eq 'Core') {
        $desktopRuntime = Split-Path ([Windows.Forms.Form].Assembly.Location)
        $uiReferences = @(Get-ChildItem -LiteralPath $desktopRuntime -Filter '*.dll' |
            Where-Object { $_.Name -match '^(System\.Windows\.Forms|System\.Drawing|System\.Private\.Windows|Accessibility)' } |
            ForEach-Object FullName)
        $uiReferences += @('System.ComponentModel.Primitives','System.Collections','System.ComponentModel.TypeConverter')
    } else {
        $uiReferences = @('System.Windows.Forms','System.Drawing')
    }
    Add-Type -TypeDefinition $uiSource -ReferencedAssemblies $uiReferences
}
[ProxyUiNative]::EnableDpiAwareness()
[Windows.Forms.Application]::EnableVisualStyles()
$dpiProbe = [Drawing.Graphics]::FromHwnd([IntPtr]::Zero)
$script:uiScale = [Math]::Max(1.0,$dpiProbe.DpiX / 96.0)
$dpiProbe.Dispose()
[ProxyUiNative]::Scale = [single]$script:uiScale

$sdk = $env:PROXY_DESKTOP_GCP_SDK
if ([string]::IsNullOrWhiteSpace($sdk)) {
    $sdk = Join-Path $PSScriptRoot '../../.gcp-cli/google-cloud-sdk'
}
$python = Join-Path $sdk 'platform/bundledpython/python.exe'
if (-not (Test-Path -LiteralPath $python -PathType Leaf)) {
    $python = 'python.exe'
}
$backend = Join-Path $PSScriptRoot 'ProxyCore.py'
$trafficFolder = Join-Path $PSScriptRoot 'state/traffic'
$script:ruleWorker = $null
$accessModes = @('global','per_app','tun')
$policies = @('split','chain','tyty','direct')
$script:worker = $null
$script:quotaWorker = $null
$script:connected = $false
$script:stopping = $false
$script:closing = $false
$script:loaded = $false
$script:loggedIn = $false
$script:resumeConnection = $ConnectAfterElevate.IsPresent
$script:preferredNode = ''
$script:upstreamPort = $null
$script:gcpActive = $false
$script:warnedMonth = $null

# Obsidian-slate palette (shared with the native helpers above).
$background = [ProxyUiNative]::Canvas
$surface = [ProxyUiNative]::Card
$recessed = [ProxyUiNative]::Recessed
$line = [ProxyUiNative]::Hairline
$ink = [ProxyUiNative]::Ink
$muted = [ProxyUiNative]::Secondary
$faint = [ProxyUiNative]::Muted
$accent = [ProxyUiNative]::Accent
$warn = [ProxyUiNative]::Warning
$danger = [ProxyUiNative]::Danger
$info = [ProxyUiNative]::Info
$accentHover = [Drawing.ColorTranslator]::FromHtml('#4ADE80')
$accentPress = [Drawing.ColorTranslator]::FromHtml('#2BB583')
$accentInk = [ProxyUiNative]::AccentInk
$raised = [Drawing.ColorTranslator]::FromHtml('#1C293B')
$raisedHover = [Drawing.ColorTranslator]::FromHtml('#24354B')
$raisedLine = [Drawing.ColorTranslator]::FromHtml('#2A3B52')
$dangerFill = [Drawing.ColorTranslator]::FromHtml('#3B1820')
$dangerHover = [Drawing.ColorTranslator]::FromHtml('#4A1E28')
$dangerLine = [Drawing.ColorTranslator]::FromHtml('#6B2A35')
$dangerText = [Drawing.ColorTranslator]::FromHtml('#FCA5A5')
$installedFonts = [Drawing.Text.InstalledFontCollection]::new()
$monoFamily = if (@($installedFonts.Families | ForEach-Object Name) -contains 'Cascadia Mono') { 'Cascadia Mono' } else { 'Consolas' }
$installedFonts.Dispose()
$script:fontCache = @{}

function Px([double]$value) { [int][Math]::Round($value * $script:uiScale) }
function Get-UiFont([double]$size=10,[string]$style='Regular',[switch]$Mono) {
    $family = if ($Mono) { $monoFamily } else { 'Microsoft YaHei UI' }
    $key = "$family|$size|$style"
    if (-not $script:fontCache.ContainsKey($key)) {
        $script:fontCache[$key] = [Drawing.Font]::new($family,[single]$size,[Drawing.FontStyle]$style)
    }
    $script:fontCache[$key]
}
function Place($parent,$item,$x,$y,$width,$height) {
    $item.SetBounds((Px $x),(Px $y),(Px $width),(Px $height))
    $parent.Controls.Add($item)
    return $item
}
function New-Label($parent,$text,$x,$y,$w,$h,$color=$ink,$size=10,$style='Regular',[switch]$Mono) {
    $item = [Windows.Forms.Label]::new()
    $item.Text = $text
    $item.ForeColor = $color
    $item.Font = Get-UiFont $size $style -Mono:$Mono
    $item.AutoEllipsis = $true
    $item.UseMnemonic = $false
    $item.TextAlign = 'MiddleLeft'
    Place $parent $item $x $y $w $h
}
function Set-ButtonKind($item,$kind) {
    switch ($kind) {
        'primary' {
            $item.Fill = $accent; $item.HoverFill = $accentHover; $item.PressFill = $accentPress
            $item.Border = [Drawing.Color]::Empty; $item.TextColor = $accentInk
        }
        'danger' {
            $item.Fill = $dangerFill; $item.HoverFill = $dangerHover; $item.PressFill = $dangerFill
            $item.Border = $dangerLine; $item.TextColor = $dangerText
        }
        default {
            $item.Fill = $raised; $item.HoverFill = $raisedHover; $item.PressFill = [ProxyUiNative]::Active
            $item.Border = $raisedLine; $item.TextColor = $ink
        }
    }
    $item.Tag = $kind
    $item.Invalidate()
}
function New-Button($parent,$text,$x,$y,$w,$kind='secondary',$h=34) {
    $item = [UiButton]::new()
    $item.Text = $text
    $item.Font = Get-UiFont 9.5
    $item.Radius = Px 7
    Set-ButtonKind $item $kind
    Place $parent $item $x $y $w $h
}
function New-Combo($parent,$x,$y,$w,$values) {
    $item = [UiCombo]::new()
    $item.Font = Get-UiFont 9.5
    $item.ItemHeight = (Px 34) - 6
    if ($values) { $item.Items.AddRange([object[]]$values) }
    Place $parent $item $x $y $w 34
}
function New-Frame($parent,$x,$y,$w,$h) {
    $frame = [UiPanel]::new()
    $frame.BackColor = $recessed
    $frame.Border = $line
    $frame.FocusBorder = [ProxyUiNative]::AccentLine
    $frame.Radius = Px 7
    Place $parent $frame $x $y $w $h
}
function New-TextBox($parent,$x,$y,$w,$h,[switch]$Multiline,[switch]$Mono) {
    $frame = New-Frame $parent $x $y $w $h
    $item = [UiTextBox]::new()
    $item.BorderStyle = 'None'
    $item.BackColor = $recessed
    $item.ForeColor = $ink
    $item.Font = if ($Mono) { Get-UiFont 9 -Mono } else { Get-UiFont 10 }
    if ($Multiline) {
        $item.Multiline = $true
        $item.ScrollBars = 'Vertical'
        $item.AcceptsReturn = $true
        $frame.Padding = [Windows.Forms.Padding]::new((Px 10),(Px 8),(Px 2),(Px 4))
        $item.Dock = 'Fill'
        $item.Add_HandleCreated({ [ProxyUiNative]::UseDarkScrollBars($this) })
    } else {
        $textHeight = $item.PreferredHeight
        $item.SetBounds((Px 10),[int][Math]::Max(0,((Px $h) - $textHeight) / 2),(Px $w) - (Px 20),$textHeight)
    }
    $frame.Controls.Add($item)
    return $item
}
function Set-Placeholder($item,$text) {
    if ($item -is [UiTextBox]) { $item.Placeholder = $text }
    elseif ($item.PSObject.Properties['PlaceholderText']) { $item.PlaceholderText = $text }
}
function New-Card($parent,$x,$y,$width,$height) {
    $item = [UiPanel]::new()
    $item.BackColor = $surface
    $item.Radius = Px 10
    Place $parent $item $x $y $width $height
}
function New-Pill($parent,$text,$x,$y,$w,$h,$color=$muted,[switch]$Mono) {
    $item = [UiPill]::new()
    $item.Text = $text
    $item.ForeColor = $color
    $item.Font = if ($Mono) { Get-UiFont 9 -Mono } else { Get-UiFont 9 }
    $item.Radius = Px 7
    Place $parent $item $x $y $w $h
}
function New-Progress($parent,$x,$y,$w,$h) {
    $item = [UiProgress]::new()
    Place $parent $item $x $y $w $h
}
function New-ListView($parent,$x,$y,$w,$h,$columns,$rowHeight) {
    $item = [UiListView]::new()
    $item.Font = Get-UiFont 9.5
    $item.HeaderFont = Get-UiFont 9
    $item.MonoFont = Get-UiFont 9 -Mono
    $item.SetRowHeight((Px $rowHeight))
    foreach ($column in $columns) { [void]$item.Columns.Add([string]$column[0],(Px $column[1])) }
    Place $parent $item $x $y $w $h
}
function Set-Form($target,$title,$width,$height) {
    $target.Text = $title
    $target.AutoScaleMode = 'None'
    $target.ClientSize = [Drawing.Size]::new((Px $width),(Px $height))
    $target.StartPosition = 'CenterParent'
    $target.FormBorderStyle = 'FixedSingle'
    $target.MaximizeBox = $false
    $target.MinimizeBox = $false
    $target.BackColor = $background
    $target.ForeColor = $ink
    $target.Font = Get-UiFont 10
    [ProxyUiNative]::EnableDoubleBuffer($target)
    $target.Add_HandleCreated({ [ProxyUiNative]::UseDarkTitleBar($this.Handle) })
}

$form = [Windows.Forms.Form]::new()
Set-Form $form 'Tyty / Google Cloud 代理' 920 750
$form.StartPosition = 'CenterScreen'
$form.MinimizeBox = $true

# Header: title, live status pill, account and login.
[void](New-Label $form '代理连接' 24 14 140 40 $ink 18 'Bold')
$status = New-Pill $form '●  未连接' 166 23 116 28 $muted
$status.Font = Get-UiFont 9.5
$account = New-Label $form 'Tyty 未登录' 440 23 322 28 $muted 9.5
$account.TextAlign = 'MiddleRight'
$loginButton = New-Button $form '登录 Tyty' 776 21 120

# Connection card: selectors and actions.
$connectionCard = New-Card $form 24 72 872 132
[void](New-Label $connectionCard '接入模式' 20 14 220 20 $muted 9)
[void](New-Label $connectionCard '分流策略' 256 14 300 20 $muted 9)
[void](New-Label $connectionCard 'Tyty 节点' 572 14 280 20 $muted 9)
$access = New-Combo $connectionCard 20 38 220 @('全局 (系统代理)','分应用 (TUN 白名单)','TUN (全局虚拟网卡)')
$policy = New-Combo $connectionCard 256 38 300 @('规则组分流 (链式 / Tyty / 直连)','全走链式 (Tyty → GCP)','仅 Tyty','本机直连')
$node = New-Combo $connectionCard 572 38 280 @()
$access.SelectedIndex = 0
$policy.SelectedIndex = 0

$connect = New-Button $connectionCard '连接' 20 84 120 'primary'
$connect.Font = Get-UiFont 10 'Bold'
$autoSync = [UiCheck]::new()
$autoSync.Text = '自动同步 GCP 入口'
$autoSync.Font = Get-UiFont 9.5
$autoSync.ForeColor = $ink
$autoSync.Checked = $true
[void](Place $connectionCard $autoSync 160 89 200 24)
$sync = New-Button $connectionCard '手动同步入口' 500 84 120
$probe = New-Button $connectionCard '检测出口' 632 84 104
$refresh = New-Button $connectionCard '刷新额度' 748 84 104

# Quota row: two equal cards with progress bars.
$tytyCard = New-Card $form 24 216 428 120
$gcpCard = New-Card $form 468 216 428 120
[void](New-Label $tytyCard 'Tyty 额度' 20 12 200 24 $muted 9.5 'Bold')
[void](New-Label $gcpCard 'GCP 额度' 20 12 200 24 $muted 9.5 'Bold')
$tytyPercent = New-Label $tytyCard '—' 230 12 178 24 $faint 9.5 -Mono
$gcpPercent = New-Label $gcpCard '—' 230 12 178 24 $faint 9.5 -Mono
$tytyPercent.TextAlign = 'MiddleRight'
$gcpPercent.TextAlign = 'MiddleRight'
$tytyQuota = New-Label $tytyCard '已用 —   总量 —   剩余 —' 20 38 388 28 $ink 11.5
$gcpQuota = New-Label $gcpCard '本月已用 —   剩余 —' 20 38 388 28 $ink 11.5
$tytyBar = New-Progress $tytyCard 20 71 388 12
$gcpBar = New-Progress $gcpCard 20 71 388 12
$gcpBar.Tick = 150 / 170
$tytyExpiry = New-Label $tytyCard '到期 —   更新 —' 20 88 388 22 $faint 9
$gcpMeter = New-Label $gcpCard '150 GiB 提醒  ·  170 GiB 断流  ·  账单月' 20 88 388 22 $faint 9

# Workspace card with custom tab navigation.
$workspace = New-Card $form 24 348 872 350
$tabs = [UiTabBar]::new()
$tabs.Font = Get-UiFont 10
$tabs.LeftPad = Px 4
[void](Place $workspace $tabs 1 6 870 43)
function Add-Tab($title) {
    $page = [Windows.Forms.Panel]::new()
    [void](Place $workspace $page 16 60 840 276)
    $tabs.AddTab($title,$page)
    return $page
}
$exitsTab = Add-Tab '出口 IP 与纯净度'
$rulesTab = Add-Tab '分流与分应用规则'
$gcpTab = Add-Tab 'GCP 设置'
$trafficTab = Add-Tab '流量日志'
$exits = New-ListView $exitsTab 0 0 840 276 @(@('域名',108),@('路由链路',118),@('出口 IP',140),@('地区 / ASN',266),@('IP 类型',98),@('纯净度 / 风险分',110)) 30
$exits.MonoColumn = 2

$editors = [Windows.Forms.Panel]::new()
[void](Place $rulesTab $editors 0 0 840 210)
$ruleNav = [UiTabBar]::new()
$ruleNav.Pill = $true
$ruleNav.Font = Get-UiFont 9.5
[void](Place $editors $ruleNav 0 0 420 32)
function Add-RulePage($title) {
    $page = [Windows.Forms.Panel]::new()
    [void](Place $editors $page 0 42 840 168)
    $ruleNav.AddTab($title,$page)
    return $page
}
function Add-RuleEditor($title,$hint) {
    $page = Add-RulePage $title
    [void](New-Label $page $hint 0 2 600 24 $muted 9)
    New-TextBox $page 0 36 840 132 -Multiline
}
$routeLabels = @{chain='Tyty → GCP'; tyty='仅 Tyty'; direct='本机直连'; reject='拦截'}
$rulesetPage = Add-RulePage '分流规则组'
$rulesetName = New-Label $rulesetPage '正在读取规则组…' 0 0 340 30 $ink 11 'Bold'
$importRuleset = New-Button $rulesetPage '导入规则组文件' 356 0 128 'primary' 30
$exportRuleset = New-Button $rulesetPage '导出规则组' 492 0 104 'secondary' 30
$resetRuleset = New-Button $rulesetPage '恢复示例规则组' 604 0 128 'secondary' 30
$openRulesetSpec = New-Button $rulesetPage '打开规则规范' 740 0 100 'secondary' 30
$rulesetSource = New-Label $rulesetPage '' 0 34 400 22 $faint 9
$rulesetCounts = New-Label $rulesetPage '' 410 34 430 22 $muted 9
$rulesetCounts.TextAlign = 'MiddleRight'
$rulesetGroups = New-ListView $rulesetPage 0 62 840 106 @(@('分组',480),@('出站',140),@('状态',100),@('规则数',120)) 26
$appProcesses = Add-RuleEditor '应用白名单' '填写 .exe 文件名，可批量粘贴'
$probeDomains = Add-RuleEditor '出口检测域名' '域名、IP 或 URL，用换行、逗号或分号分隔'
$pickProcess = New-Button ($appProcesses.Parent.Parent) '选择运行中的程序' 680 0 160 'secondary' 30
$previewDomain = New-TextBox $rulesTab 0 220 300 34
$previewProcess = New-TextBox $rulesTab 312 220 180 34
Set-Placeholder $previewDomain '域名、IP 或 URL'
Set-Placeholder $previewProcess '进程名（可选）'
$previewButton = New-Button $rulesTab '预览走向' 504 220 104
$saveRules = New-Button $rulesTab '保存规则' 736 220 104 'primary'
$previewResult = New-Label $rulesTab '' 0 256 840 20 $accent 9

[void](New-Label $gcpTab 'GCP IPv4' 0 0 300 20 $muted 9)
$endpoint = New-TextBox $gcpTab 0 24 300 34 -Mono
$saveEndpoint = New-Button $gcpTab '保存地址' 312 24 104 'primary'
[void](New-Label $gcpTab '运行日志' 0 72 300 20 $muted 9)
$log = New-TextBox $gcpTab 0 96 840 180 -Multiline -Mono
$log.ReadOnly = $true
$trafficView = New-TextBox $trafficTab 0 42 840 234 -Multiline -Mono
$trafficView.ReadOnly = $true
$trafficView.WordWrap = $false
$trafficView.ScrollBars = 'Both'
[void](New-Label $trafficTab '最近 5 分钟 · 显示末尾 500 条 · 完整记录在本地目录' 0 4 600 24 $muted 9)
$openTraffic = New-Button $trafficTab '打开目录' 736 0 104 'secondary' 30
$openTraffic.Add_Click({
    [void][IO.Directory]::CreateDirectory($trafficFolder)
    Start-Process -FilePath explorer.exe -ArgumentList ('"' + $trafficFolder + '"') -WindowStyle Hidden
})
function Update-TrafficLog([switch]$Cleanup) {
    $cutoff = [DateTime]::UtcNow.AddMinutes(-5)
    $oldest = $cutoff.ToString('yyyyMMdd-HHmm')
    $stamp = $cutoff.ToString("yyyy-MM-ddTHH:mm:ss'Z'")
    if (-not $Cleanup -and $tabs.SelectedTab -ne $trafficTab) { return }
    $records = [Collections.Generic.Queue[string]]::new()
    foreach ($file in (Get-ChildItem -LiteralPath $trafficFolder -File -Filter '*.log' -ErrorAction SilentlyContinue | Sort-Object Name)) {
        if ($file.BaseName -notmatch '^\d{8}-\d{4}$') { continue }
        if ([string]::CompareOrdinal($file.BaseName,$oldest) -lt 0) {
            if ($Cleanup) { Remove-Item -LiteralPath $file.FullName -ErrorAction SilentlyContinue }
            continue
        }
        if ($tabs.SelectedTab -ne $trafficTab) { continue }
        try {
            $share = [IO.FileShare]::ReadWrite -bor [IO.FileShare]::Delete
            $stream = [IO.File]::Open($file.FullName,[IO.FileMode]::Open,[IO.FileAccess]::Read,$share)
            try {
                $reader = [IO.StreamReader]::new($stream)
                while (($record = $reader.ReadLine()) -ne $null) {
                    if ([string]::CompareOrdinal($record,$stamp) -lt 0) { continue }
                    $records.Enqueue($record)
                    if ($records.Count -gt 500) { [void]$records.Dequeue() }
                }
            } finally { $stream.Dispose() }
        } catch [IO.IOException] { continue }
    }
    if ($tabs.SelectedTab -ne $trafficTab) { return }
    $text = $records -join [Environment]::NewLine
    if ($text -eq $trafficView.Text) { return }
    $follow = $trafficView.SelectionLength -eq 0
    $trafficView.Text = $text
    if ($follow) {
        $trafficView.SelectionStart = $trafficView.TextLength
        $trafficView.ScrollToCaret()
    }
}
$logRefresh = [Windows.Forms.Timer]::new()
$logRefresh.Interval = 2000
$logRefresh.Add_Tick({ if ($trafficView.SelectionLength -eq 0) { Update-TrafficLog } })
$logCleanup = [Windows.Forms.Timer]::new()
$logCleanup.Interval = 300000
$logCleanup.Add_Tick({ $log.Clear(); Update-TrafficLog -Cleanup })
$tabs.Add_SelectedIndexChanged({ Update-TrafficLog })

# Footer strip: live notice, local port, GCP guard.
$notice = New-Label $form '就绪' 24 710 484 28 $muted 9
$portPill = New-Pill $form '127.0.0.1:10808' 520 711 164 26 $muted -Mono
$rulesetGuard = New-Pill $form '防直连 GCP 保护' 696 711 200 26 $faint

function Write-Status($message,[switch]$Warning) {
    $notice.Text = $message
    $notice.ForeColor = if ($Warning) { $warn } else { $muted }
    if ($log.TextLength -gt 12000) { $log.Clear() }
    $log.AppendText(('[{0:HH:mm:ss}] {1}' -f (Get-Date),$message) + [Environment]::NewLine)
}
function Set-Status($text,$color=$muted) {
    $status.Text = "●  $text"
    $status.ForeColor = $color
}
function Update-Controls {
    $busy = [bool]$script:worker
    $locked = $busy -or -not $script:loaded -or $script:closing
    foreach ($control in $access,$policy,$node,$autoSync,$endpoint,$saveEndpoint) {
        $control.Enabled = -not $locked
    }
    $rulesLocked = -not $script:loaded -or $script:closing -or [bool]$script:ruleWorker -or ($busy -and -not $script:connected)
    foreach ($control in $editors,$previewDomain,$previewButton,$saveRules) { $control.Enabled = -not $rulesLocked }
    $previewProcess.Enabled = -not $rulesLocked -and $access.SelectedIndex -eq 1
    $node.Enabled = $node.Enabled -and $policy.SelectedIndex -ne 3 -and $node.Items.Count -gt 0
    $autoSync.Enabled = $autoSync.Enabled -and $policy.SelectedIndex -in 0,1
    $loginButton.Enabled = -not ($locked -or $script:quotaWorker)
    $connect.Enabled = ((-not $locked -and -not $script:ruleWorker) -or ($busy -and $script:worker.Action -eq 'run')) -and
        -not ($script:stopping -or $script:closing)
    $sync.Enabled = -not ($locked -or $script:quotaWorker)
    $probe.Enabled = $script:connected -and -not $script:stopping
    $refresh.Enabled = (-not $locked -or $script:connected) -and -not ($script:quotaWorker -or $script:stopping -or $script:closing)
    $connectKind = if ($busy -and $script:worker.Action -eq 'run') { 'danger' } else { 'primary' }
    if ($connect.Tag -ne $connectKind) { Set-ButtonKind $connect $connectKind }
}

function New-Worker($action,$arguments=@(),$payload=$null) {
    $start = [Diagnostics.ProcessStartInfo]::new()
    $start.FileName = $python
    $start.UseShellExecute = $false
    $start.CreateNoWindow = $true
    $start.RedirectStandardInput = $true
    $start.RedirectStandardOutput = $true
    $start.StandardInputEncoding = [Text.UTF8Encoding]::new($false)
    $start.StandardOutputEncoding = [Text.UTF8Encoding]::new($false)
    $start.Environment['PYTHONUTF8'] = '1'
    foreach ($arg in @($backend,$action) + @($arguments)) { $start.ArgumentList.Add([string]$arg) }
    $child = [Diagnostics.Process]::Start($start)
    try {
        if ($null -ne $payload) {
            $child.StandardInput.WriteLine(($payload | ConvertTo-Json -Compress -Depth 5))
        }
        if ($action -ne 'run') { $child.StandardInput.Close() }
    } catch {
        $child.Dispose()
        throw
    }
    [pscustomobject]@{Process=$child; Line=$child.StandardOutput.ReadLineAsync(); Action=$action; Failed=$false}
}
function Start-Task($action,$arguments=@(),$payload=$null) {
    if ($script:worker) { return }
    try {
        $script:worker = New-Worker $action $arguments $payload
        Update-Controls
    } catch {
        Write-Status $_.Exception.Message -Warning
    }
}
function Node-Arguments {
    if ($null -ne $node.SelectedItem) { @('--node-name',[string]$node.SelectedItem) }
}
function Current-Preferences {
    @{
        access_mode = $accessModes[$access.SelectedIndex]
        route_policy = $policies[$policy.SelectedIndex]
        selected_node = $script:preferredNode
        auto_sync_gcp = $autoSync.Checked
    }
}
function Save-Preferences {
    if (-not $script:preferencesDirty) { return $true }
    $entry = New-Worker 'save-settings' @() (Current-Preferences)
    try {
        $result = $entry.Line.GetAwaiter().GetResult() | ConvertFrom-Json
        if ($result.kind -ne 'settings_saved') { throw [InvalidOperationException]::new([string]$result.message) }
        $script:preferencesDirty = $false
        return $true
    } catch {
        Write-Status $_.Exception.Message -Warning
        return $false
    } finally {
        $entry.Process.Dispose()
    }
}

function Set-Meter($bar,$label,[double]$ratio,$color,$text) {
    $bar.Value = $ratio
    $bar.BarColor = $color
    $label.Text = $text
    $label.ForeColor = if ($ratio -gt 0) { $color } else { $faint }
}
function Show-TytyQuota($data) {
    if ($null -eq $data) {
        $tytyQuota.Text = '已用 —   总量 —   剩余 —'
        $tytyExpiry.Text = '到期 —   更新 —'
        Set-Meter $tytyBar $tytyPercent 0 $accent '—'
        return
    }
    $tytyQuota.Text = '已用 {0:0.##} GiB  ·  剩余 {2:0.##} / {1:0.##} GiB' -f ($data.used / 1GB),($data.total / 1GB),($data.left / 1GB)
    $expiry = if ($data.expires -gt 0) { [DateTimeOffset]::FromUnixTimeSeconds([long]$data.expires).ToLocalTime().ToString('yyyy-MM-dd HH:mm') } else { '—' }
    $updated = [DateTimeOffset]::FromUnixTimeSeconds([long]$data.updated).ToLocalTime().ToString('MM-dd HH:mm')
    $tytyExpiry.Text = "到期 $expiry   ·   更新 $updated"
    $ratio = if ($data.total -gt 0) { [Math]::Min(1.0,[Math]::Max(0.0,[double]$data.used / [double]$data.total)) } else { 0.0 }
    $color = if ($ratio -ge 0.95) { $danger } elseif ($ratio -ge 0.85) { $warn } else { $accent }
    Set-Meter $tytyBar $tytyPercent $ratio $color ('{0:0.#}%' -f ($ratio * 100))
}
function Show-GcpQuota($data) {
    $gcpQuota.Text = '本月已用 {0:0.##} GiB   剩余 {1:0.##} GiB' -f ($data.used / 1GB),($data.remaining / 1GB)
    $gcpMeter.Text = "账单月 $($data.month)  ·  150 GiB 提醒  ·  170 GiB 断流"
    $gcpQuota.ForeColor = if ($data.used -ge 150GB -or $data.level -ge 150) { $warn } else { $ink }
    $ratio = [Math]::Min(1.0,[Math]::Max(0.0,[double]$data.used / 170GB))
    $meterColor = if ($gcpQuota.ForeColor -eq $warn) { $warn } else { $accent }
    Set-Meter $gcpBar $gcpPercent $ratio $meterColor ('{0:0.#} / 170 GiB' -f ($data.used / 1GB))
    if ($gcpQuota.ForeColor -eq $warn -and $script:warnedMonth -ne $data.month) {
        $script:warnedMonth = $data.month
        [Media.SystemSounds]::Exclamation.Play()
    }
}
function Show-Ruleset($data) {
    $rulesetGroups.BeginUpdate()
    try {
        $rulesetGroups.Items.Clear()
        if ($null -eq $data) {
            $rulesetName.Text = '无法读取规则组'
            $rulesetSource.Text = ''
            $rulesetCounts.Text = ''
            return
        }
        $rulesetName.Text = $data.name
        $source = if ($data.source) { $data.source } else { '内联导入' }
        $rulesetSource.Text = "$source  ·  默认 $($routeLabels[$data.default_outbound])"
        $counts = $data.counts
        $rulesetCounts.Text = "链式 $($counts.chain) 条  ·  仅 Tyty $($counts.tyty) 条  ·  直连 $($counts.direct) 条  ·  拦截 $($counts.reject) 条"
        foreach ($group in $data.groups) {
            $item = [Windows.Forms.ListViewItem]::new([string]$group.name)
            $state = if ($group.enabled) { '启用' } else { '停用' }
            foreach ($field in @($routeLabels[$group.outbound],$state,$group.rule_count)) {
                [void]$item.SubItems.Add([string]$field)
            }
            [void]$rulesetGroups.Items.Add($item)
        }
    } finally {
        $rulesetGroups.EndUpdate()
        $rulesetGroups.FitLastColumn()
    }
}
function Show-Inventory($data) {
    $script:loadingControls = $true
    try {
        $script:loggedIn = $data.logged_in
        $account.Text = if ($data.logged_in) { $data.email } else { 'Tyty 未登录' }
        $account.ForeColor = if ($data.logged_in) { $ink } else { $muted }
        $loginButton.Text = if ($data.logged_in) { '切换账号' } else { '登录 Tyty' }
        $script:preferredNode = $data.settings.selected_node
        $node.Items.Clear()
        $node.Items.AddRange([object[]]@($data.nodes))
        $node.SelectedIndex = [int]$data.default_index
        Show-TytyQuota $data.tyty
        Show-Ruleset $data.ruleset
        $rulesetGuard.Text = if ($data.gcp_guard) { '防直连 GCP 保护：已启用' } else { '防直连 GCP 保护：地址待修正' }
        $rulesetGuard.ForeColor = if ($data.gcp_guard) { $accent } else { $warn }
        if ($data.ruleset_error) { Write-Status $data.ruleset_error -Warning }
        if (-not $script:loaded) {
            $access.SelectedIndex = [array]::IndexOf($accessModes,$data.settings.access_mode)
            $policy.SelectedIndex = [array]::IndexOf($policies,$data.settings.route_policy)
            $autoSync.Checked = $data.settings.auto_sync_gcp
            $appProcesses.Lines = [string[]]$data.settings.app_processes
            $probeDomains.Lines = [string[]]$data.settings.probe_domains
            $endpoint.Text = $data.address
            if ($StartupAccessMode) { $access.SelectedIndex = [array]::IndexOf($accessModes,$StartupAccessMode) }
            if ($StartupRoutePolicy) { $policy.SelectedIndex = [array]::IndexOf($policies,$StartupRoutePolicy) }
            if ($NoAutoSyncGcp) { $autoSync.Checked = $false }
            if ($StartupNode64) {
                $name = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($StartupNode64))
                $index = $node.Items.IndexOf($name)
                if ($index -ge 0) { $node.SelectedIndex = $index }
                else {
                    $script:resumeConnection = $false
                    Write-Status '所选 Tyty 节点已不在订阅中，请重新选择。' -Warning
                }
            }
        }
        $script:loaded = $true
    } finally { $script:loadingControls = $false }
}
function Show-Exits($data) {
    $exits.BeginUpdate()
    try {
        $exits.Items.Clear()
        foreach ($row in $data.domains) {
            $item = [Windows.Forms.ListViewItem]::new([string]$row.domain)
            $region = @($row.country,$row.city,$row.asn,$row.organization) | Where-Object { $_ }
            foreach ($field in @($row.route_label,$row.ip,($region -join ' · '),$row.ip_type,$row.purity_text)) {
                [void]$item.SubItems.Add($(if ($field) { [string]$field } else { '—' }))
            }
            if ($row.error -or $row.purity_level -eq '高风险') { $item.ForeColor = $danger }
            [void]$exits.Items.Add($item)
        }
    } finally {
        $exits.EndUpdate()
        $exits.FitLastColumn()
    }
    $missing = @($data.outbounds.PSObject.Properties | Where-Object { $_.Value.error })
    if ($missing.Count) { Write-Status '部分出口检测暂不可用。' -Warning }
    else { Write-Status '出口检测已更新。' }
}
function Receive-Result($entry,$data) {
    switch ($data.kind) {
        'inventory' { Show-Inventory $data }
        'status' { Write-Status $data.message }
        'synced' {
            $verb = if ($data.changed) { '已更新' } else { '已确认' }
            Write-Status "GCP 入口白名单$verb $($data.source)"
        }
        'connected' {
            if ($script:stopping) { return }
            $script:connected = $true
            $script:upstreamPort = $data.upstream_port
            $script:gcpActive = [bool]$data.gcp_active
            $connect.Text = '断开'
            Set-Status '已连接' $accent
            if ($data.port) { $portPill.Text = "127.0.0.1:$($data.port)" }
            Write-Status "127.0.0.1:$($data.port)  ·  正在检测出口"
            Update-Controls
        }
        'exit_report' { if (-not $script:stopping) { Show-Exits $data } }
        'proxy_changed' { Write-Status $data.message -Warning }
        'tyty_quota' { Show-TytyQuota $data.tyty }
        'quota' { Show-GcpQuota $data.gcp }
        'quota_error' { Write-Status $data.message -Warning }
        'rule_preview' {
            $previewResult.ForeColor = $accent
            $context = if ($access.SelectedIndex -eq 1 -and -not $previewProcess.Text.Trim()) { '（白名单内应用）' } else { '' }
            $previewResult.Text = "$($data.domain) → $($data.route)$context（命中 $($data.group) / $($data.rule)）"
        }
        'ruleset_imported' {
            Show-Ruleset $data.ruleset
            $previewResult.ForeColor = $accent
            $previewResult.Text = if ($script:connected) { '规则组已更新，重新连接后生效。' } else { '规则组已更新。' }
            Write-Status $previewResult.Text
        }
        'ruleset_exported' { Write-Status "已导出 $($data.path)" }
        'settings_saved' {
            $script:preferencesDirty = $false
            $appProcesses.Lines = [string[]]$data.settings.app_processes
            $probeDomains.Lines = [string[]]$data.settings.probe_domains
            $previewResult.ForeColor = $accent
            $previewResult.Text = if ($script:connected) { '规则已保存，重新连接后生效。' } else { '规则已保存。' }
            Write-Status $previewResult.Text
        }
        'endpoint_saved' {
            $endpoint.Text = $data.address
            $rulesetGuard.Text = '防直连 GCP 保护：已启用'
            $rulesetGuard.ForeColor = $accent
            Write-Status 'GCP 地址已保存。'
        }
        'error' {
            $entry.Failed = $true
            Write-Status $data.message -Warning
            if ($entry.Action -in 'preview-rules','save-settings','import-ruleset','export-ruleset','reset-ruleset') {
                $previewResult.ForeColor = $warn
                $previewResult.Text = $data.message
            }
            if ($entry.Action -eq 'run') { Set-Status '连接失败' $danger }
        }
    }
}

function Read-Login {
    $dialog = [Windows.Forms.Form]::new()
    try {
        Set-Form $dialog 'Tyty 登录' 400 256
        [void](New-Label $dialog '登录 Tyty 账号' 24 16 352 30 $ink 13 'Bold')
        [void](New-Label $dialog '邮箱' 24 56 352 20 $muted 9)
        $email = New-TextBox $dialog 24 78 352 34
        if ($script:loggedIn) { $email.Text = $account.Text }
        [void](New-Label $dialog '密码' 24 122 352 20 $muted 9)
        $password = New-TextBox $dialog 24 144 352 34
        $password.UseSystemPasswordChar = $true
        $cancel = New-Button $dialog '取消' 128 202 116
        $cancel.DialogResult = 'Cancel'
        $submit = New-Button $dialog '登录' 256 202 120 'primary'
        $submit.DialogResult = 'OK'
        $dialog.AcceptButton = $submit
        $dialog.CancelButton = $cancel
        if ($dialog.ShowDialog($form) -ne 'OK') { return }
        if (-not $email.Text.Trim() -or -not $password.Text) {
            Write-Status '请输入 Tyty 邮箱和密码。' -Warning
            return
        }
        @{email=$email.Text.Trim(); password=$password.Text}
    } finally { $dialog.Dispose() }
}
function Start-Login([bool]$continueConnection) {
    if ($script:quotaWorker) { Write-Status '请等待额度刷新完成。'; return }
    $login = Read-Login
    if ($login) {
        $script:resumeConnection = $continueConnection
        Write-Status '正在登录 Tyty…'
        Start-Task 'login' @() $login
        if (-not $script:worker) { $script:resumeConnection = $false }
    }
}
function Test-Administrator {
    $principal = [Security.Principal.WindowsPrincipal]::new([Security.Principal.WindowsIdentity]::GetCurrent())
    return $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}
function Start-Connection {
    try {
        if (-not (Save-Preferences)) { return }
        $mode = $accessModes[$access.SelectedIndex]
        $routing = $policies[$policy.SelectedIndex]
        if ($routing -ne 'direct' -and -not $script:loggedIn) { Start-Login $true; return }
        if ($routing -ne 'direct' -and $null -eq $node.SelectedItem) {
            Write-Status '当前订阅没有可用的 Tyty 节点。' -Warning
            return
        }
        if ($mode -ne 'global' -and -not (Test-Administrator)) {
            $launch = @('-NoProfile','-STA','-WindowStyle','Hidden','-File',('"' + $PSCommandPath + '"'),
                        '-ConnectAfterElevate','-StartupAccessMode',$mode,'-StartupRoutePolicy',$routing)
            if ($routing -ne 'direct' -and $node.SelectedItem) {
                $launch += @('-StartupNode64',[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes([string]$node.SelectedItem)))
            }
            if (-not $autoSync.Checked) { $launch += '-NoAutoSyncGcp' }
            Start-Process -FilePath (Get-Process -Id $PID).Path -Verb RunAs -WindowStyle Hidden -ArgumentList $launch
            $form.Close()
            return
        }
        $parameters = @('--access-mode',$mode,'--route-policy',$routing) + @(Node-Arguments)
        $parameters += $(if ($autoSync.Checked) { '--auto-sync-gcp' } else { '--no-auto-sync-gcp' })
        $exits.Items.Clear()
        Start-Task 'run' $parameters
        if ($script:worker) {
            $connect.Text = '取消连接'
            Set-Status '正在连接' $warn
        }
    } catch { Write-Status $_.Exception.Message -Warning }
}
function Send-Command($command) {
    if ($script:worker -and $script:worker.Action -eq 'run') {
        try {
            $script:worker.Process.StandardInput.WriteLine($command)
            $script:worker.Process.StandardInput.Flush()
        } catch { Write-Status $_.Exception.Message -Warning }
    }
}
function Start-Quota([switch]$GcpOnly) {
    if ($script:quotaWorker -or ($script:worker -and -not $script:connected)) { return }
    try {
        $parameters = @(Node-Arguments)
        if ($script:upstreamPort) { $parameters += @('--upstream-port',[string]$script:upstreamPort) }
        if ($GcpOnly) { $parameters += '--gcp-only' }
        $script:quotaWorker = New-Worker 'quota' $parameters
        Update-Controls
    } catch { Write-Status $_.Exception.Message -Warning }
}

$progress = [Windows.Forms.Timer]::new()
$progress.Interval = 100
$progress.Add_Tick({
    foreach ($slot in 'worker','quotaWorker','ruleWorker') {
        $work = Get-Variable -Name $slot -Scope Script -ValueOnly
        while ($work -and $work.Line.IsCompleted) {
            try {
                $line = $work.Line.GetAwaiter().GetResult()
                if ($null -ne $line) {
                    if ($line) { Receive-Result $work ($line | ConvertFrom-Json) }
                    $work.Line = $work.Process.StandardOutput.ReadLineAsync()
                    continue
                }
            } catch {
                $work.Failed = $true
                Write-Status $_.Exception.Message -Warning
            }
            $work.Process.Dispose()
            Set-Variable -Name $slot -Scope Script -Value $null
            if ($work.Action -eq 'run') {
                if (-not $work.Failed) { Set-Status '已断开' }
                $script:connected = $false
                $script:stopping = $false
                $script:upstreamPort = $null
                $script:gcpActive = $false
                $connect.Text = '连接'
            }
            Update-Controls
            if ($work.Action -in 'login','info' -and $script:resumeConnection) {
                $script:resumeConnection = $false
                if (-not ($work.Failed -or $script:closing) -and $script:loaded) { Start-Connection }
            }
            break
        }
    }
    if ($script:closing -and -not ($script:worker -or $script:quotaWorker -or $script:ruleWorker)) { $form.Close() }
})

$preferencesTimer = [Windows.Forms.Timer]::new()
$preferencesTimer.Interval = 450
$preferencesTimer.Add_Tick({
    $preferencesTimer.Stop()
    if (-not $script:worker) {
        try { [void](Save-Preferences) } catch { Write-Status $_.Exception.Message -Warning }
    }
})
function Preference-Changed {
    if ($script:loaded -and -not $script:loadingControls) {
        $script:preferencesDirty = $true
        $preferencesTimer.Stop()
        $preferencesTimer.Start()
        Update-Controls
    }
}
$access.Add_SelectedIndexChanged({ Preference-Changed })
$policy.Add_SelectedIndexChanged({ Preference-Changed })
$node.Add_SelectionChangeCommitted({
    $script:preferredNode = [string]$node.SelectedItem
    Preference-Changed
})
$autoSync.Add_CheckedChanged({ Preference-Changed })

$loginButton.Add_Click({ Start-Login $false })
$connect.Add_Click({
    if ($script:worker -and $script:worker.Action -eq 'run') {
        $script:stopping = $true
        Send-Command 'stop'
        Set-Status '正在断开' $warn
        Update-Controls
    } else { Start-Connection }
})
$sync.Add_Click({
    if (-not $script:loggedIn) { Start-Login $false; return }
    Start-Task 'sync' @(Node-Arguments)
})
$probe.Add_Click({ Send-Command 'probe'; Write-Status '正在检测出口…' })
$refresh.Add_Click({ Start-Quota })
function Get-RuleChanges {
    $changes = Current-Preferences
    $changes.app_processes = @($appProcesses.Lines)
    $changes.probe_domains = @($probeDomains.Lines)
    $changes
}
function Start-RuleTask($action,$payload) {
    if ($script:ruleWorker) { return }
    try {
        $script:ruleWorker = New-Worker $action @() $payload
        Update-Controls
    } catch {
        Write-Status $_.Exception.Message -Warning
    }
}
$importRuleset.Add_Click({
    $dialog = [Windows.Forms.OpenFileDialog]::new()
    try {
        $dialog.Filter = '规则组文件 (*.yaml;*.yml;*.json)|*.yaml;*.yml;*.json'
        $dialog.InitialDirectory = Join-Path $PSScriptRoot 'rules'
        if ($dialog.ShowDialog($form) -eq 'OK') { Start-RuleTask 'import-ruleset' @{path=$dialog.FileName} }
    } finally { $dialog.Dispose() }
})
$exportRuleset.Add_Click({
    $dialog = [Windows.Forms.SaveFileDialog]::new()
    try {
        $dialog.Filter = 'YAML 规则组 (*.yaml)|*.yaml'
        $dialog.InitialDirectory = $PSScriptRoot
        $dialog.DefaultExt = 'yaml'
        $dialog.FileName = 'ruleset.yaml'
        if ($dialog.ShowDialog($form) -eq 'OK') { Start-RuleTask 'export-ruleset' @{path=$dialog.FileName} }
    } finally { $dialog.Dispose() }
})
$resetRuleset.Add_Click({ Start-RuleTask 'reset-ruleset' $null })
$openRulesetSpec.Add_Click({
    $directory = Join-Path $PSScriptRoot 'rules'
    Start-Process -FilePath explorer.exe -ArgumentList ('"' + $directory + '"')
})
$saveRules.Add_Click({ Start-RuleTask 'save-settings' (Get-RuleChanges) })
$previewButton.Add_Click({
    $processName = if ($previewProcess.Enabled) { $previewProcess.Text } else { '' }
    Start-RuleTask 'preview-rules' @{settings=(Get-RuleChanges);domain=$previewDomain.Text;process=$processName}
})
$previewDomain.Add_KeyDown({
    if ($_.KeyCode -eq 'Enter') { $_.SuppressKeyPress = $true; $previewButton.PerformClick() }
})
$saveEndpoint.Add_Click({ Start-Task 'save-endpoint' @() @{address=$endpoint.Text} })
$pickProcess.Add_Click({
    $dialog = [Windows.Forms.Form]::new()
    try {
        Set-Form $dialog '从运行中进程添加' 400 440
        [void](New-Label $dialog '按住 Ctrl / Shift 可多选' 20 12 360 22 $muted 9)
        $frame = New-Frame $dialog 20 40 360 332
        $frame.Padding = [Windows.Forms.Padding]::new((Px 4))
        $items = [UiListBox]::new()
        $items.Font = Get-UiFont 9.5
        $items.ItemHeight = Px 26
        $items.SelectionMode = 'MultiExtended'
        $items.Dock = 'Fill'
        $frame.Controls.Add($items)
        $names = @(Get-Process | ForEach-Object { $_.ProcessName + '.exe' } | Sort-Object -Unique)
        $items.Items.AddRange([object[]]$names)
        $cancel = New-Button $dialog '取消' 132 388 116
        $cancel.DialogResult = 'Cancel'
        $add = New-Button $dialog '添加' 260 388 120 'primary'
        $add.DialogResult = 'OK'
        $dialog.AcceptButton = $add
        $dialog.CancelButton = $cancel
        if ($dialog.ShowDialog($form) -eq 'OK') {
            $appProcesses.Lines = [string[]](@($appProcesses.Lines) + @($items.SelectedItems) | Select-Object -Unique)
        }
    } finally { $dialog.Dispose() }
})

$meter = [Windows.Forms.Timer]::new()
$meter.Interval = 60000
$meter.Add_Tick({ if ($script:connected -and -not $script:stopping -and $script:gcpActive) { Start-Quota -GcpOnly } })
$form.Add_FormClosing({
    $meter.Stop()
    $logRefresh.Stop()
    $logCleanup.Stop()
    if ($script:worker -or $script:quotaWorker -or $script:ruleWorker) {
        $_.Cancel = $true
        $script:closing = $true
        $script:stopping = $true
        Send-Command 'stop'
        Update-Controls
        return
    }
    $preferencesTimer.Stop()
    try { [void](Save-Preferences) } catch { Write-Status $_.Exception.Message -Warning }
    $progress.Stop()
})
$form.Add_Shown({ Update-Controls; Start-Task 'info'; $progress.Start(); $meter.Start(); Update-TrafficLog -Cleanup; $logRefresh.Start(); $logCleanup.Start() })
[void]$form.ShowDialog()
