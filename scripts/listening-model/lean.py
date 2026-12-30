# Whisper-base cut down to one job: how likely are these known words in this sound? Sound in, one number per word piece out.
import math,torch,torch.nn as nn,torch.nn.functional as F
from transformers import WhisperForConditionalGeneration as M,WhisperProcessor as P
KEEP=8000
def heads(x,h=8):return x.reshape(x.shape[0],-1,h,64).transpose(1,2)
class Ear(nn.Module):
    def __init__(s,m,p,secs=8):
        super().__init__();e=m.model.encoder;s.e=e;s.n=secs*16000
        t=torch.arange(400)*2*math.pi/400;k=torch.arange(201)[:,None];w=torch.hann_window(400)
        s.register_buffer('dft',torch.cat([torch.cos(k*t)*w,torch.sin(k*t)*w])[:,None].float())
        s.register_buffer('mel',torch.tensor(p.feature_extractor.mel_filters).float().T);s.register_buffer('pos',e.embed_positions.weight[:secs*50].clone())
    def forward(s,x): # [1, secs*16000]
        x=F.pad(x[:,None],(200,200),mode='reflect');y=F.conv1d(x,s.dft,stride=160)[:,:,:-1];r,i=y[:,:201],y[:,201:]
        q=torch.matmul(s.mel,r*r+i*i).clamp(min=1e-10).log()/math.log(10);q=(torch.maximum(q,q.max()-8)+4)/4
        e=s.e;h=F.gelu(e.conv2(F.gelu(e.conv1(q)))).permute(0,2,1)+s.pos
        for L in e.layers:
            a=L.self_attn;z=L.self_attn_layer_norm(h);A=(heads(a.q_proj(z))*.125)@heads(a.k_proj(z)).transpose(2,3)
            h=h+a.out_proj((A.softmax(-1)@heads(a.v_proj(z))).transpose(1,2).reshape(1,-1,512));z=L.final_layer_norm(h);h=h+L.fc2(F.gelu(L.fc1(z)))
        return e.layer_norm(h)
class Fit(nn.Module):
    def __init__(s,m):
        super().__init__();s.d=m.model.decoder
        s.register_buffer('mask',torch.triu(torch.full((40,40),-1e9),1));s.register_buffer('out',s.d.embed_tokens.weight[:KEEP].T.clone())
    def forward(s,ids,h): # ids [B,4+N], h [1,T,512] -> [B,N]
        d=s.d;E=d.embed_tokens.weight;n=ids.shape[1];x=E[ids]+d.embed_positions.weight[:n]
        for L in d.layers:
            a=L.self_attn;z=L.self_attn_layer_norm(x);A=(heads(a.q_proj(z))*.125)@heads(a.k_proj(z)).transpose(2,3)+s.mask[:n,:n]
            x=x+a.out_proj((A.softmax(-1)@heads(a.v_proj(z))).transpose(1,2).reshape(x.shape[0],-1,512))
            a=L.encoder_attn;z=L.encoder_attn_layer_norm(x);A=(heads(a.q_proj(z))*.125)@heads(a.k_proj(h)).transpose(2,3)
            x=x+a.out_proj((A.softmax(-1)@heads(a.v_proj(h))).transpose(1,2).reshape(x.shape[0],-1,512));z=L.final_layer_norm(x);x=x+L.fc2(F.gelu(L.fc1(z)))
        x=d.layer_norm(x)[:,3:-1];return (x*E[ids[:,4:]]).sum(-1)-torch.logsumexp(x@s.out,-1)
def load(root):
    m=M.from_pretrained(root+'/whisper-base',attn_implementation='eager').eval();return m,P.from_pretrained(root+'/whisper-base')
